/** Panel section of the workshop: import a Rhino or Blender model, place it on the site. */

import { HULL_NOTE } from '../volume/drawings';
import './import.css';
import { el } from '../ui/dom';
import { placing } from '../dxf/lambert';
import type { Frame, Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import { groundAt, type Ground } from '../volume/site3d';
import type { Read } from './job';
import { createModel, type ImportedModel, type ModelSolid, type Placed } from './model';
import { centreOf, firstPlace, toSite, UNITS, unitName, type Fit, type HeightFrom, type Placement } from './placement';
import { BadModel, HEAVY, MAX_FILE, TOO_BIG, type UpAxis } from './raw';
import { EXTENSIONS, openFile, read, type Kind } from './read';
import { dropFile, dropOrphans, getFile, putFile, savedList, saveList, type Saved } from './store';

export interface ImportOptions {
  stage: Stage3D;
  frame: Frame;
  /** The drawn piece of the parcel, workshop metres. */
  parcel: Pt[];
  parcelId: string;
  /** Asked each time: it arrives after the workshop opens. */
  ground: () => Ground | null;
  /** Finished floor of the project (NGF): Z = 0 of our DXF export. */
  baseZ?: () => number;
  /** A model was added, moved, hidden or removed: redraw, shadows included. */
  onChange: () => void;
}

const MAX_MODELS = 10;
const fr = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const FITS: Record<Fit, string> = {
  lambert: 'Coordonnées Lambert-93 reconnues : modèle placé là où il a été dessiné.',
  polis: 'Repère de l’export DXF de Polis reconnu : modèle placé là où il a été dessiné. Sinon, utilisez « Centrer sur la parcelle ».',
  centre: 'Coordonnées sans rapport avec le site : modèle centré sur la parcelle et posé au sol.',
};
/** Beside any drawing that uses the footprint of a model whose `exact()` is false. */
export { HULL_NOTE };
/** A ground sheet without thickness is left out from the start; a slab may be a terrace, so it is only offered. */
const SHEET = 0.05;
let made = 0;

interface Row { id: string; name: string; kind: Kind; placed: Placed; root: HTMLElement; sync(): void; refit(): void }

export function importSection({ stage, frame, parcel, parcelId, ground, baseZ = stage.datum, onChange }: ImportOptions) {
  const rows: Row[] = [];
  let closed = false;
  let running: AbortController | null = null;
  const site = placing(frame).origin;
  const levels = () => ({ datum: stage.datum(), baseZ: baseZ(), ground: ground() });

  // --- choosing a file -------------------------------------------------------
  const picker = el('input', { type: 'file', accept: EXTENSIONS.join(','), hidden: true, onchange: () => {
    const f = picker.files?.[0];
    picker.value = '';
    if (f) void add(f);
  } });
  const choose = el('button', { class: 'btn', type: 'button', 'aria-describedby': 'im-formats', onclick: () => (running ? running.abort() : picker.click()) }, 'Importer un modèle…');
  const status = el('p', { class: 'srcline', role: 'status' });
  const error = el('p', { class: 'vw-alert im-error', role: 'alert', hidden: true });
  const zone = el('div', { class: 'im-drop' }, choose, picker,
    el('p', { class: 'srcline', id: 'im-formats' }, 'Rhino (.3dm), Blender (.blend), .glb, .gltf ou .obj, 100 Mo au plus. Ou déposez le fichier ici ou sur la vue 3D.'));
  const list = el('div', { class: 'im-list' });
  const root = el('section', { class: 'im' }, el('p', { class: 'eyebrow' }, 'Modèle importé (Rhino, Blender)'), zone, status, error, list);

  const fail = (text: string) => {
    error.textContent = text;
    error.hidden = !text;
  };
  const words = (e: unknown) => (e instanceof BadModel ? e.message : 'Ce modèle n’a pas pu être lu : fichier abîmé ou trop lourd pour cet ordinateur.');

  const holdsFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  // Beside the zone, the browser would leave Polis to open the file.
  const guard = (e: DragEvent) => { if (holdsFile(e)) e.preventDefault(); };
  const over = (e: DragEvent) => { if (holdsFile(e)) zone.classList.add('on'); };
  const out = () => zone.classList.remove('on');
  const drop = (e: DragEvent) => {
    out();
    if (!holdsFile(e)) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length > 1) return fail('Déposez un seul fichier à la fois.');
    if (files[0]) void add(files[0]);
  };
  window.addEventListener('dragover', guard);
  window.addEventListener('drop', guard);
  const targets = [zone, stage.host];
  for (const t of targets) {
    t.addEventListener('dragover', over);
    t.addEventListener('dragleave', out);
    t.addEventListener('drop', drop);
  }

  async function add(file: File): Promise<void> {
    if (running) return fail('Un modèle est déjà en cours de lecture.');
    fail('');
    status.textContent = '';
    if (rows.length >= MAX_MODELS) return fail(`${MAX_MODELS} modèles au plus par parcelle : supprimez-en un d’abord.`);
    const stop = (running = new AbortController());
    choose.textContent = 'Annuler';
    root.setAttribute('aria-busy', 'true');
    try {
      if (file.size > MAX_FILE) throw new BadModel(TOO_BIG);
      const { read: got, kind, bytes } = await openFile(file.name, new Uint8Array(await file.arrayBuffer()), site, (what) => { status.textContent = what; }, stop.signal);
      if (closed || stop.signal.aborted) return;
      const id = `${Date.now().toString(36)}-${(made++).toString(36)}`;
      const row = show(id, file.name, kind, got, null);
      row.root.querySelector('details')!.open = true;
      onChange();
      // The list first: if Polis is closed while the file is being stored, it is found again next time.
      const listed = save();
      const kept = await putFile(parcelId, id, bytes).then(() => true, () => false);
      if (closed) return;
      status.textContent = kept && listed ? `« ${file.name} » importé et gardé avec cette parcelle, sur cet ordinateur.` : '';
      if (!kept) fail('Modèle affiché mais non enregistré : la mémoire du navigateur est pleine. Il faudra l’importer de nouveau.');
    } catch (e) {
      if (closed) return;
      status.textContent = '';
      if (!stop.signal.aborted) fail(words(e));
      if (!(e instanceof BadModel)) console.error(e);
    } finally {
      running = null;
      choose.textContent = 'Importer un modèle…';
      root.removeAttribute('aria-busy');
      if (stop.signal.aborted && !closed) status.textContent = 'Import annulé.';
    }
  }

  function save(): boolean {
    const ok = saveList(parcelId, [...rows.map(({ id, name, kind, placed }) => ({ id, name, kind, placement: placed.model.placement() })), ...lost]);
    if (!ok) fail('Position non enregistrée : la mémoire du navigateur est pleine.');
    return ok;
  }

  // --- one model -------------------------------------------------------------
  /** `saved`: its place from last time; null: a new file, placed by its coordinates. */
  function show(id: string, name: string, kind: Kind, got: Read, saved: Placement | null): Row {
    const { baked } = got;
    const unit = got.unit ?? 1;
    const place: Placement = saved ?? {
      at: centreOf(parcel), from: 'sol', up: 0, turn: 0, unit, scale: 1, axis: got.up, visible: true, card: got.plain, bare: false,
    };
    const placed = createModel(id, name, baked, place, levels);
    let fit: Fit | null = null;
    const middle = centreOf(parcel);
    /** Puts the middle of what is shown at `at`: a ground sheet left out must not pull the building aside. */
    const shownAt = (at: Pt, turn: number): Pt => {
      const [x, y] = toSite({ at: [0, 0], turn })(placed.offset());
      return [at[0] - x, at[1] - y];
    };
    const refit = () => {
      const now = placed.model.placement();
      const g = ground();
      const first = firstPlace(placed.placeBox(), now.unit, frame, parcel, g && groundAt(g, middle));
      fit = first.fit;
      placed.update({ ...now, at: shownAt(first.at, first.turn), from: first.from, up: first.up, turn: first.turn });
    };
    /** A new model's sheet is left out until the user says otherwise. Asked again with another unit or axis: it may only be flat then. */
    let bareByItself = !saved;
    const leaveSheet = () => {
      if (bareByItself) placed.update({ ...placed.model.placement(), bare: (placed.floor()?.level ?? 1) <= SHEET });
    };
    leaveSheet();
    if (!saved) refit();
    stage.scene.add(placed.model.group);

    const change = (next: Partial<Placement>) => {
      placed.update({ ...placed.model.placement(), ...next });
      sync();
      save();
      onChange();
    };
    const syncs: (() => void)[] = [];
    const sync = () => syncs.forEach((f) => f());
    const labelled = (label: string, control: HTMLElement, unitLabel?: string) => {
      control.id = `im-${id}-${label.normalize('NFD').replace(/[^a-z]+/gi, '-')}`;
      return el('div', { class: 'vw-field' }, el('label', { for: control.id }, label), control, unitLabel === undefined ? null : el('span', { class: 'muted' }, unitLabel));
    };
    const number = (label: string, unitLabel: string, digits: number, [min, max]: [number, number], step: number, get: (p: Placement) => number, set: (v: number) => Partial<Placement>) => {
      const input = el('input', { class: 'inp mono', type: 'number', min, max, step, onchange: () => {
        const v = input.valueAsNumber;
        if (v >= min && v <= max) change(set(v));
        else sync();
      } });
      syncs.push(() => { input.value = String(+get(placed.model.placement()).toFixed(digits)); });
      return labelled(label, input, unitLabel);
    };
    const choice = <T extends string>(label: string, options: [T, string][], get: (p: Placement) => T, set: (v: T) => void) => {
      const s = el('select', { class: 'inp', onchange: () => set(s.value as T) }, ...options.map(([v, t]) => el('option', { value: v }, t)));
      syncs.push(() => { s.value = get(placed.model.placement()); });
      return labelled(label, s);
    };
    const tick = (label: string, get: (p: Placement) => boolean, set: (v: boolean) => Partial<Placement>) => {
      const input = el('input', { type: 'checkbox', onchange: () => change(set(input.checked)) });
      syncs.push(() => { input.checked = get(placed.model.placement()); });
      return el('label', { class: 'im-check' }, input, label);
    };
    const fact = (k: string, get: () => string) => {
      const v = el('span', { class: 'v' });
      syncs.push(() => { v.textContent = get(); });
      return el('div', { class: 'kv' }, el('span', { class: 'k' }, k), v);
    };
    const note = (get: () => string, cls = 'srcline') => {
      const p = el('p', { class: cls });
      syncs.push(() => {
        p.textContent = get();
        p.hidden = !p.textContent;
      });
      return p;
    };
    /** Changing unit or axis starts again from the file's coordinates, unless the user has moved the model. */
    const resize = (next: Partial<Placement>) => {
      placed.update({ ...placed.model.placement(), ...next });
      leaveSheet();
      if (fit) refit();
      change({});
    };
    const moved = (next: Partial<Placement>) => {
      fit = null;
      return next;
    };

    /** Offered only when the model brings its own ground. */
    const floorTick = () => {
      const label = tick('Ignorer le sol du modèle', (p) => p.bare, (bare) => {
        bareByItself = false;
        return { bare };
      });
      const size = el('span', { class: 'muted' });
      label.append(size);
      syncs.push(() => {
        const f = placed.floor();
        label.hidden = !f;
        size.textContent = f ? `(${fr(f.size[0], 0)} × ${fr(f.size[1], 0)} m)` : '';
      });
      return label;
    };
    const units = UNITS.map(([v, t]): [string, string] => [String(v), t]);
    for (const u of [unit, place.unit]) if (!units.some(([v]) => Number(v) === u)) units.push([String(u), unitName(u)]);
    const state = el('span', { class: 'rstatus' });
    syncs.push(() => { state.textContent = placed.model.placement().visible ? '' : 'masqué'; });
    const box = el('details', { class: 'rule' },
      el('summary', {}, el('span', { class: 'im-name', title: name }, name), state),
      note(() => (fit ? FITS[fit] : '')),
      ...got.notes.map((t) => el('p', { class: 'missing' }, t)),
      baked.triangles > HEAVY ? el('p', { class: 'missing' }, `${fr(baked.triangles / 1e6)} millions de triangles : la vue 3D sera lente sur un ordinateur portable. Simplifiez le modèle si besoin.`) : null,
      fact('Longueur × largeur', () => placed.size().slice(0, 2).map((v) => fr(v, 2)).join(' × ') + ' m'),
      fact('Hauteur', () => `${fr(placed.size()[2], 2)} m`),
      fact('Pied et sommet', () => `${fr(placed.model.base())} à ${fr(placed.model.top())} m NGF`),
      fact('Triangles', () => baked.triangles.toLocaleString('fr-FR')),
      note(() => {
        const m = Math.max(...placed.size());
        return m > 500 || m < 1 ? `Dimensions inhabituelles pour un bâtiment (${fr(m, 2)} m) : vérifiez l’unité.` : '';
      }, 'vw-alert'),
      note(() => (placed.model.exact() ? '' : `${HULL_NOTE} L’ombre en plan est donc trop grande. La vue 3D et la coupe restent exactes.`), 'missing'),
      el('p', { class: 'eyebrow' }, 'Place'),
      number('Vers l’est', 'm', 2, [-1000, 1000], 0.1, (p) => p.at[0], (v) => moved({ at: [v, placed.model.placement().at[1]] })),
      number('Vers le nord', 'm', 2, [-1000, 1000], 0.1, (p) => p.at[1], (v) => moved({ at: [placed.model.placement().at[0], v] })),
      number('Rotation', '°', 2, [-360, 360], 1, (p) => p.turn, (v) => moved({ turn: v })),
      choice<HeightFrom>('Hauteur depuis', [['sol', 'le sol'], ['projet', 'le sol fini'], ['ngf', '0 NGF']], (p) => p.from, (from) => {
        // Same height, counted from elsewhere.
        const z = placed.model.base();
        placed.update({ ...placed.model.placement(), from, up: 0 });
        change(moved({ up: z - placed.model.base() }));
      }),
      number('Hauteur du pied', 'm', 2, [-9000, 9000], 0.1, (p) => p.up, (v) => moved({ up: v })),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => change(moved({ from: 'sol', up: 0 })) }, 'Poser au sol'),
        el('button', { class: 'btn', type: 'button', onclick: () => change(moved({ at: shownAt(middle, placed.model.placement().turn) })) }, 'Centrer sur la parcelle')),
      note(() => (placed.model.placement().from === 'sol' && !ground() ? 'Terrain non reçu : le modèle est posé sur un sol plat.' : '')),
      el('p', { class: 'eyebrow' }, 'Taille et aspect'),
      choice('Unité du fichier', units, (p) => units.find(([v]) => Math.abs(Number(v) - p.unit) < 1e-9 * p.unit)![0], (v) => resize({ unit: Number(v) })),
      number('Échelle', '×', 4, [0.0001, 10000], 0.1, (p) => p.scale, (v) => ({ scale: v })),
      choice<UpAxis>('Axe vertical', [['z', 'Z (Rhino)'], ['y', 'Y (glTF)']], (p) => p.axis, (axis) => resize({ axis })),
      tick('Matière maquette (blanc)', (p) => p.card, (card) => ({ card })),
      floorTick(),
      tick('Afficher ce modèle', (p) => p.visible, (visible) => ({ visible })),
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => remove(row) }, 'Supprimer ce modèle')));
    const row: Row = { id, name, kind, placed, root: el('div', {}, box), sync, refit: () => { if (fit) refit(); } };
    rows.push(row);
    list.append(row.root);
    sync();
    return row;
  }

  function remove(row: Row): void {
    rows.splice(rows.indexOf(row), 1);
    row.placed.dispose();
    row.root.remove();
    save();
    void dropFile(parcelId, row.id).catch(() => {});
    fail('');
    status.textContent = `« ${row.name} » supprimé de Polis. Votre fichier d’origine n’est pas touché.`;
    choose.focus();
    onChange();
  }

  /** A model that cannot be read any more: its name stays, with a way to be rid of it. */
  function showLost(s: Saved, why: string): void {
    const box = el('div', { class: 'missing' }, el('p', { class: 'im-lost' }, `« ${s.name} » : ${why}`),
      el('button', { class: 'btn', type: 'button', onclick: () => {
        lost.splice(lost.indexOf(s), 1);
        box.remove();
        save();
        void dropFile(parcelId, s.id).catch(() => {});
        status.textContent = `« ${s.name} » supprimé de Polis. Votre fichier d’origine n’est pas touché.`;
        choose.focus();
      } }, 'Supprimer'));
    list.append(box);
  }

  // --- models of last time ---------------------------------------------------
  /** Known, but not readable this time: their place is kept. */
  const lost = savedList(parcelId);
  const leaving = new AbortController();
  const ready = (async () => {
    for (const s of [...lost]) {
      status.textContent = `Lecture de « ${s.name} »…`;
      try {
        const bytes = await getFile(parcelId, s.id);
        if (closed) return;
        if (!bytes) {
          showLost(s, 'ce fichier n’est plus dans la mémoire du navigateur. Importez-le de nouveau, puis supprimez cette ligne.');
          continue;
        }
        const got = await read(s.kind, bytes, site, leaving.signal);
        if (closed) return;
        show(s.id, s.name, s.kind, got, s.placement);
        // Only now: if it could not be shown, its line must stay.
        lost.splice(lost.indexOf(s), 1);
        onChange();
      } catch (e) {
        if (closed) return;
        showLost(s, words(e));
      }
    }
    status.textContent = '';
    if (!closed) await dropOrphans(parcelId, () => savedList(parcelId).map((s) => s.id)).catch(() => {});
  })();

  return {
    root,
    /** Every model, hidden ones included. */
    models: (): ImportedModel[] => rows.map((r) => r.placed.model),
    /** Blocks of the visible models, for the shadows of the plan and the sun map. */
    solids: (): ModelSolid[] => rows.filter((r) => r.placed.model.placement().visible).flatMap((r) => r.placed.model.solids()),
    /** After the terrain, the datum or the finished floor has changed. */
    refresh(): void {
      for (const r of rows) {
        // A model placed by its coordinates before the terrain came may have been read at the wrong height.
        r.refit();
        r.placed.update();
        r.sync();
      }
    },
    /** Models of last time are on screen. */
    ready,
    dispose(): void {
      closed = true;
      running?.abort();
      leaving.abort();
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
      for (const t of targets) {
        t.removeEventListener('dragover', over);
        t.removeEventListener('dragleave', out);
        t.removeEventListener('drop', drop);
      }
      for (const r of rows) r.placed.dispose();
      rows.length = 0;
      root.remove();
    },
  };
}
export type ImportSection = ReturnType<typeof importSection>;
