/** « Relevé de terrain » in the Volume step: the survey standing on the maquette, with the same colours and filters as the map. */

import './field.css';
import type { CreateAnalysis } from '../analysis/contract';
import { rayAt } from '../analysis/facades/layer';
import { createPress } from '../ui/touch';
import { el } from '../ui/dom';
import type { Pt } from '../volume/frame';
import { groundAt } from '../volume/site3d';
import { createCard } from './card';
import type { Item } from './model';
import { createFieldScene } from './scene';
import { ALL, passes, rowsOf, sayMany, symbolSvg } from './show';
import { getPicture, loadField } from './store';
import { sayHour } from './time';

export const createFieldAnalysis: CreateAnalysis = (o) => {
  const id = o.dossier.parcel.id;
  const urls = new Map<string, Promise<string | null>>();
  const url = (i: Item, which: 'file' | 'ink') => {
    const a = i[which];
    if (!a || i.kind === 'entretien') return Promise.resolve(null);
    let u = urls.get(a.sha256);
    if (!u) urls.set(a.sha256, u = getPicture(id, a).then((b) => (b ? URL.createObjectURL(new Blob([b as BlobPart], { type: which === 'ink' ? 'image/png' : 'image/jpeg' })) : null), () => null));
    return u;
  };
  const scene = createFieldScene(o.stage, o.frame, url);
  const root = el('section', { class: 'fd-3d', 'aria-label': 'Relevé de terrain' });
  let on = false;
  let hour: number | null = null;
  let layerId: string | null | undefined;
  let chosen: string | null = null;
  let away = 0;
  const card = createCard({ url, edit: null, close: () => pick(null), open: (x) => pick(x) });
  o.stage.host.append(card.root);

  const pick = (x: string | null) => { chosen = x; void draw(); };
  const read = () => loadField(id);
  const soil = () => { const n = o.now(); const g = n.site?.ground; return { at: (p: Pt) => (g ? groundAt(g, p) : n.baseZ), half: g?.half ?? 150 }; };

  async function draw(): Promise<void> {
    const data = read();
    const all = data?.items.filter((i) => i.where) ?? [];
    const layer = data?.layers.find((l) => l.id === (layerId === undefined ? data.layers.find((x) => all.some((i) => i.tags[x.id] !== undefined))?.id : layerId)) ?? null;
    const shown = all.filter((i) => passes(i, { ...ALL, hours: hour === null ? null : [hour, hour + 1] }));
    const slider = el('input', { type: 'range', min: '5', max: '23', step: '1', value: String(hour ?? 12), 'aria-label': 'Heure du relevé', oninput: () => { hour = Number(slider.value); says.textContent = sayHours(); }, onchange: () => { hour = Number(slider.value); void draw(); } });
    const says = el('span', { class: 'mono' }, sayHours());
    root.replaceChildren(...([
      el('p', { class: 'muted' }, 'Ce que vous avez noté sur place, posé sur la maquette. Observations d’étudiants, pas des mesures officielles.'),
      !data ? el('p', { class: 'err' }, 'Le relevé gardé ici ne peut pas être lu.')
        : !all.length ? el('p', {}, 'Rien de placé pour le moment. Le relevé se fait à l’étape Site.')
          : el('button', { type: 'button', class: `btn${on ? '' : ' primary'}`, 'aria-pressed': String(on), onclick: () => { if (on) stop(); else { on = true; o.onStart(); void draw(); } } }, on ? 'Retirer de la maquette' : `Poser sur la maquette (${all.length})`),
      on && data && data.layers.length > 0 && el('label', { class: 'fd-field' }, 'Couleurs', el('select', { onchange: (e: Event) => { layerId = (e.target as HTMLSelectElement).value || null; void draw(); } }, el('option', { value: '', selected: !layer }, 'Par sorte'), ...data.layers.map((l) => el('option', { value: l.id, selected: l === layer }, l.name)))),
      on && el('div', { class: 'fd-row' }, el('button', { type: 'button', class: `chip${hour === null ? ' on' : ''}`, 'aria-pressed': String(hour === null), onclick: () => { hour = null; void draw(); } }, 'Toutes les heures'), slider, says),
      on && el('div', { class: 'fd-legend' }, ...rowsOf(shown, layer).filter((r) => r.n).map((r) => { const s = el('span', {}); s.innerHTML = `<svg viewBox="-13 -13 26 26" width="20" height="20" aria-hidden="true">${symbolSvg(r, 11)}</svg>`; return el('p', {}, s, ` ${r.name} `, el('b', { class: 'mono' }, String(r.n))); })),
      on && el('p', { class: 'srcline' }, `${sayMany(shown)}.${hour !== null && all.some((i) => !i.time) ? ' Les observations sans heure ne sont pas montrées.' : ''}${away ? ` ${away} hors du terrain dessiné.` : ''}`),
    ] as (HTMLElement | false | null)[]).filter((x) => !!x) as HTMLElement[]);
    card.show(on ? shown.find((i) => i.id === chosen) ?? null : null, shown);
    if (!on) return;
    const s = soil();
    const got = await scene.show(shown, layer, s.at, s.half, chosen);
    if (on && got.away !== away) { away = got.away; void draw(); }
  }
  const sayHours = () => (hour === null ? 'toutes' : `de ${sayHour(hour)} à ${sayHour(hour + 1)}`);

  const press = createPress();
  const { canvas } = o.stage;
  const down = (e: PointerEvent) => press.down(e, on && !o.busy());
  const up = (e: PointerEvent) => { if (press.up(e) && on && !o.busy()) { const hit = scene.at(rayAt(o.stage, e.clientX, e.clientY)); if (hit || chosen) pick(hit); } };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerup', up);
  function stop(): void {
    if (!on) return;
    on = false;
    chosen = null;
    scene.clear();
    void draw();
  }
  void draw();
  return {
    id: 'releve', title: 'Relevé de terrain', root, stop, refresh: () => void draw(),
    dispose() {
      on = false;
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', up);
      card.root.remove();
      scene.dispose();
      urls.forEach((u) => void u.then((x) => x && URL.revokeObjectURL(x)));
    },
  };
};
