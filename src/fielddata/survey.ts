/** The survey open on this parcel: what it holds, what is added to it, what is kept. No drawing here. */

import { inFrance, metres, vague, type LonLat } from './geo';
import { Refused } from '../chat/files/kinds';
import type { Clue } from './place';
import { dateOf, fromFile, guessShift, placeAll, placedByHand, sayShift } from './place';
import { blank, filesOf, isVoice, MAX, newId, type FieldData, type Item, type Where } from './model';
import { HEIC, type Opened, type Small } from './open';
import type { Answer } from './open.worker';
import { dropPictures, getPicture, loadField, putPicture, saveField } from './store';
import { windowCorners } from './sheet/ink';
import { fieldPart } from './part';
import { FAIR_ERROR } from './sheet/find';
import { lighter, span, type Route } from './track';
import { looksVoice, readVoice } from './voice';
import type { Table } from './table';
import { sayTime, toWall } from './time';

/** One line of what became of a file. */
export interface Said { name: string; text: string; bad?: boolean; /** The item it made. */ id?: string }
/** Themes of the printed sheet (src/survey/sheet.ts), by number. */
const TOPICS = ['Relevé', 'Soleil', 'Sons', 'Usages', 'Vues', 'Matières', 'Odeurs', 'Entrées', 'Ma prévision'];
const FAR = 5000;
const fr = (v: number) => Math.round(v).toLocaleString('fr-FR');

/** `town`: added to the words looked for at the address service. */
export function createSurvey(parcelId: string, centre: LonLat, town: string, changed: () => void) {
  const first = loadField(parcelId);
  let data: FieldData = first ?? blank();
  /** What is kept here is damaged: nothing may be written over it. */
  const damaged = first === null;
  let trouble = damaged ? 'Le relevé gardé dans ce navigateur est abîmé : il est laissé tel quel. Ce que vous ajoutez maintenant ne sera pas gardé.' : '';
  let author = '';
  // With their hours, for this session only: where someone walked, second by second, is not kept.
  let routes: Route[] = [];
  let shift = 0;
  const worlds = new Map<string, number>();
  let back: { data: FieldData; what: string } | null = null;
  let closed = false;
  /** Files read by the import under way, not in the survey yet: closing must not lose them. */
  let pending: Item[] = [];

  /** What this survey last read or wrote. Anything else there belongs to a project opened since, or to another window. */
  const slot = fieldPart.slot(parcelId);
  let kept = localStorage.getItem(slot);
  const taken = () => localStorage.getItem(slot) !== kept;
  /** What is kept is what is on the screen: only then may a picture be erased, for the kept text may still name it. */
  const safe = () => !closed && !trouble && !taken();

  function save(): void {
    if (closed) return;
    if (!damaged && taken()) trouble = 'Le relevé de cette parcelle a changé ailleurs (autre fenêtre ou projet ouvert depuis) : ce changement n’est pas enregistré, pour ne rien effacer. Fermez le relevé, puis rouvrez-le.';
    else if (!damaged) {
      const r = saveField(parcelId, data);
      trouble = r === 'ok' ? '' : r === 'big' ? 'Le relevé est trop long pour être gardé : raccourcissez un entretien ou effacez des éléments. Le dernier changement n’est pas enregistré.' : 'Le navigateur est plein : le dernier changement n’est pas enregistré. Exportez le relevé, puis libérez de la place.';
      kept = localStorage.getItem(slot);
    }
    changed();
  }
  /** `what`: said beside « Annuler »; without it the change is small and cannot be taken back in one touch. */
  function set(next: FieldData, what?: string): void { put(next, what ? { data, what } : null); }
  function put(next: FieldData, undo: typeof back): void {
    if (closed) return;
    const gone = [...filesOf(data), ...(back ? filesOf(back.data) : [])];
    back = undo;
    data = next;
    save();
    // Pictures of what was erased stay until « Annuler » no longer needs them.
    drop(gone);
  }
  function drop(gone: ReturnType<typeof filesOf>): void {
    if (gone.length && safe()) void dropPictures(parcelId, gone, { layers: [], items: [...data.items, ...pending, ...(back?.data.items ?? [])] });
  }
  /** A small change also goes into what « Annuler » brings back: words typed after a drag are not lost with it. */
  function patch(id: string, p: Partial<Item>, what?: string): void {
    const apply = (d: FieldData): FieldData => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...p } : i)) });
    if (what) set(apply(data), what); else put(apply(data), back && { ...back, data: apply(back.data) });
  }
  function forgetBack(): void {
    if (!back) return;
    const gone = filesOf(back.data);
    back = null;
    drop(gone);
  }

  // --- reading files, one at a time, away from the page ---
  let worker: Worker | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  /** One at a time: an answer never goes to the file of another request. */
  function open(name: string, bytes: ArrayBuffer): Promise<Answer> {
    const mine = queue.then(() => (closed ? { no: 'Le relevé a été fermé.' } : openNow(name, bytes)));
    queue = mine.catch(() => {});
    return mine;
  }
  function openNow(name: string, bytes: ArrayBuffer): Promise<Answer> {
    return new Promise((done) => {
      worker ??= new Worker(new URL('./open.worker.ts', import.meta.url), { type: 'module' });
      const w = worker;
      const end = (a: Answer) => { clearTimeout(timer); done(a); };
      const stop = (no: string) => { w.terminate(); if (worker === w) worker = null; end({ no }); };
      const timer = window.setTimeout(() => stop('Lecture trop longue : le fichier est sans doute abîmé. Il a été laissé de côté.'), 60_000);
      w.onmessage = ({ data: a }: MessageEvent<Answer>) => end(a);
      w.onerror = () => stop('Fichier trop lourd pour cet ordinateur : il n’a pas pu être lu.');
      w.postMessage({ name, bytes }, [bytes]);
    });
  }
  const keepPicture = (s: Small, name: string) => putPicture(parcelId, s.bytes, name, 'image');
  /** Those of the import under way count too: a project file keeps no more. */
  const room = () => MAX.files - filesOf({ layers: [], items: [...data.items, ...pending] }).length;
  const make = (p: Partial<Item> & Pick<Item, 'kind'>): Item => ({ id: newId(), title: '', text: '', where: null, tags: {}, ...(author && { author }), ...p });

  async function fromPicture(o: Extract<Opened, { is: 'picture' }>): Promise<{ items: Item[]; said: Said }> {
    const say = (text: string, bad = false): Said => ({ name: o.name, text, bad });
    if (o.sheet) {
      const { spec, errorMm, marks, empty } = o.sheet;
      if (room() < 2) throw new Refused(`Le relevé a déjà ${MAX.files} images : c’est le plus qu’un projet peut garder.`);
      const error = Math.max(1, (errorMm * spec.scale) / 1000);
      const corners = windowCorners(spec);
      const at: LonLat = [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];
      const item = make({
        kind: 'croquis', title: `${TOPICS[spec.topic ?? 0] ?? 'Relevé'}, feuille ${spec.sheet}`, where: { at, how: 'feuille', error }, corners, sheet: { number: spec.sheet, scale: spec.scale, ...(spec.topic !== undefined && { topic: spec.topic }) },
        file: await keepPicture(o.sheet.page, 'feuille.jpg'), ...(!empty && { ink: await keepPicture(o.sheet.ink, 'traits.png') }), ...(spec.topic === 8 && { before: true as const }),
      });
      const other = spec.parcelId.replace(/\W/g, '') !== parcelId.toUpperCase().replace(/\W/g, '');
      return { items: [item], said: say(`Feuille ${spec.sheet} reconnue, 1:${spec.scale}, placée à ${fr(error)} m près.${errorMm > FAIR_ERROR || marks < 3 ? ' Des coins manquent sur la photo : reprenez-la en entier pour être plus précis.' : ''}${empty ? ' Aucun trait trouvé : dessinez avec un stylo foncé ou de couleur.' : ''}${other ? ` Attention : c’est la feuille d’une autre parcelle (${spec.parcelId}).` : ''}`, other) };
    }
    if (o.small && room() < 1) throw new Refused(`Le relevé a déjà ${MAX.files} images : c’est le plus qu’un projet peut garder.`);
    const clue: Clue = { shot: o.shot, named: o.named };
    const { where, old } = fromFile(clue);
    const d = dateOf(clue);
    const item = make({
      kind: 'photo', where, ...(d && { time: d.time, timeBy: d.by }), ...(where && o.shot.dir !== null && { dir: o.shot.dir, dirBy: 'appareil' as const }), ...(o.shot.open && { open: o.shot.open }),
      ...(o.small ? { file: await keepPicture(o.small, 'photo.jpg') } : {}),
    });
    if (d) worlds.set(item.id, d.world);
    const none = o.sent ? `Position retirée par ${o.sent}. Demandez la photo « en tant que document » (ou « original »), ou copiez-la par câble.`
      : o.shot.void ? 'L’appareil n’avait pas de signal GPS.'
        : o.shot.has ? 'Pas de position dans le fichier : la localisation était coupée, ou c’est un appareil sans GPS.'
          : 'Aucune donnée de prise de vue : capture d’écran, ou photo passée par une messagerie ou un site. Envoyez le fichier d’origine (« en tant que document »).';
    const far = where && metres(where.at, centre);
    const text = !where ? none : far! > FAR ? `Placée à ${fr(far! / 1000)} km de la parcelle : vérifiez que c’est la bonne photo.` : old ? `La position date de ${old} min avant la photo : vérifiez-la.` : 'Placée par sa position GPS.';
    return { items: [item], said: { ...say(`${text}${o.why ? ` ${HEIC}` : ''}`, !where || far! > FAR || !!old), id: item.id } };
  }

  function fromTable(t: Table): Item[] {
    return t.rows.slice(0, MAX.items).map((r) => make({
      kind: 'tableau', title: r.name || r.address, text: [r.text, r.name && r.address, ...Object.entries(r.more).map(([k, v]) => `${k} : ${v}`)].filter(Boolean).join('\n'),
      where: r.at && { at: r.at, how: 'fichier', error: null }, ...(r.time && { time: r.time, timeBy: 'main' as const }), ...(r.author && { author: r.author }),
    }));
  }

  /** Place again what has no position of its own. Returns how many now have one. */
  function settle(items: Item[]): Item[] { return placeAll(items, routes, shift, worlds); }

  async function add(files: File[], tell: (s: Said, done: number, of: number) => void): Promise<void> {
    const fresh: Item[] = pending = [];
    const lines: Said[] = [];
    // Tracks first: photos are then placed at once.
    const order = [...files].sort((a, b) => Number(/\.(gpx|kml|geojson)$/i.test(b.name)) - Number(/\.(gpx|kml|geojson)$/i.test(a.name)));
    let newRoute = false;
    for (const [n, f] of order.entries()) {
      if (closed) return;
      const say = (text: string, bad = false, id?: string) => { const s = { name: f.name, text, bad, id }; lines.push(s); if (!closed) tell(s, n + 1, order.length); };
      try {
        if (data.items.length + fresh.length >= MAX.items) throw new Refused(`Le relevé a déjà ${MAX.items} éléments.`);
        if (f.size > 60_000_000) throw new Refused(`Trop gros : ${fr(f.size / 1e6)} Mo, pour 60 Mo au plus.`);
        if (looksVoice(f.name, f.type)) {
          if (room() < 1) throw new Refused(`Le relevé a déjà ${MAX.files} fichiers.`);
          const v = readVoice(new Uint8Array(await f.arrayBuffer()));
          const item = make({ kind: 'entretien', title: 'Entretien enregistré', where: v.at && { at: v.at, how: 'gps', error: null }, ...(v.time && { time: v.time, timeBy: 'appareil' as const }), file: await putPicture(parcelId, v.clean, `voix.${v.type.split('/')[1]}`, 'document'), consent: { given: false, what: '' } });
          if (v.world) worlds.set(item.id, v.world);
          fresh.push(item);
          say(`Voix enregistrée${v.time ? ` ${sayTime(v.time)}` : ''}. Notez l’accord de la personne : sans lui, l’entretien ne sort pas de cet ordinateur. Polis ne transcrit pas : écoutez et notez.`, false, item.id);
          continue;
        }
        const a = await open(f.name, await f.arrayBuffer());
        if ('no' in a) throw new Refused(a.no);
        const o = a.ok;
        if (o.is === 'picture') {
          const got = await fromPicture(o);
          fresh.push(...got.items);
          say(got.said.text, got.said.bad, got.items[0].id);
        } else if (o.is === 'table') {
          const items = fromTable(o.table);
          const kept = items.slice(0, MAX.items - data.items.length - fresh.length);
          fresh.push(...kept);
          const placed = kept.filter((i) => i.where).length;
          const far = kept.filter((i) => i.where && !inFrance(i.where.at)).length;
          say(`${kept.length} lignes${o.table.crs ? `, coordonnées lues en ${o.table.crs}` : ''}. ${placed} placées${kept.length > placed ? `, ${kept.length - placed} à placer${o.table.rows.some((r) => r.address) ? ' (par leur adresse, si vous le demandez)' : ''}` : ''}.${far ? ` ${far} hors de France : vérifiez les colonnes.` : ''}`, kept.length > placed || !!far);
        } else if (o.is === 'geo') {
          const timed = o.geo.routes.filter((r) => r.points.some((p) => p.t));
          routes = [...routes, ...timed];
          newRoute ||= timed.length > 0;
          const made = [...o.geo.routes.slice(0, 40).map((r) => {
            let line = lighter(r.points.map((p) => p.at));
            for (let off = 3; line.length > 400; off *= 2) line = lighter(line, off);
            const t = r.points.find((p) => p.t)?.t;
            return make({ kind: 'trace', title: r.name || 'Parcours', route: line, where: { at: line[0], how: 'fichier', error: null }, ...(t && { time: toWall(t), timeBy: 'appareil' as const }) });
          }), ...o.geo.spots.map((s) => make({ kind: 'note', title: s.name, text: [s.text, ...Object.entries(s.more ?? {}).filter(([, v]) => v !== s.name && v !== s.text).map(([k, v]) => `${k} : ${v}`)].filter(Boolean).join('\n'), where: { at: s.at, how: 'fichier', error: null }, ...(s.t && { time: toWall(s.t), timeBy: 'appareil' as const }) }))];
          const kept = made.slice(0, MAX.items - data.items.length - fresh.length);
          fresh.push(...kept);
          const left = o.geo.routes.length + o.geo.spots.length - kept.length;
          const t = span(timed);
          say(`${[o.geo.routes.length && `${o.geo.routes.length} tracé${o.geo.routes.length > 1 ? 's' : ''}`, o.geo.spots.length && `${o.geo.spots.length} point${o.geo.spots.length > 1 ? 's' : ''}`].filter(Boolean).join(' et ')}, ${o.said}.${t ? ` Marche du ${sayTime(toWall(t[0]))} à ${toWall(t[1]).slice(11, 16).replace(':', ' h ')} : elle place les photos sans position, par leur heure.` : ' Sans heures : ce tracé ne peut pas placer de photos.'}${left ? ` ${left} laissé${left > 1 ? 's' : ''} de côté : 40 tracés par fichier et ${MAX.items} éléments par relevé au plus.` : ''}`, left > 0);
        } else {
          const text = o.text.slice(0, MAX.text);
          const item = make({ kind: 'entretien', /* The name of the file often is the name of the person. */ title: '', text: o.said.length ? '' : text, consent: { given: false, what: '' }, ...(o.said.length && { marks: o.said.slice(0, MAX.marks) }) });
          fresh.push(item);
          say(`Texte lu.${o.text.length > MAX.text || o.said.length > MAX.marks ? ' Trop long : seul le début est gardé.' : ''} Notez l’accord de la personne. Les lieux cités sont proposés sur sa fiche.`, false, item.id);
        }
      } catch (e) {
        say(e instanceof Refused ? e.message : 'Ce fichier n’a pas pu être gardé : le navigateur est peut-être plein.', true);
      }
    }
    if (!fresh.length || closed) return;
    if (newRoute && shift === 0) {
      const g = guess([...data.items, ...fresh]);
      if (g && Math.abs(g.shift) >= 30) { shift = g.shift; tell({ name: 'Heure de l’appareil', text: `D’après les photos qui ont une position, il faut ${sayShift(shift)} pour suivre le tracé (écart restant : ${fr(g.off)} m). Corrigez si besoin.` }, order.length, order.length); }
    }
    pending = [];
    const waiting = new Set(fresh.filter((i) => !i.where && i.time).map((i) => i.id));
    set({ ...data, items: settle([...data.items, ...fresh]) }, fresh.length > 1 ? `${fresh.length} éléments ajoutés` : '1 élément ajouté');
    for (const i of data.items) if (waiting.has(i.id) && i.where) tell({ name: lines.find((l) => l.id === i.id)?.name ?? 'Photo', id: i.id, text: i.where.how === 'trace' ? `Placée par son heure sur le tracé, à environ ${i.where.error} m près.` : `Estimée d’après les photos voisines, à environ ${i.where.error} m près.` }, order.length, order.length);
  }

  const guess = (items: Item[]) => guessShift(items.flatMap((i) => (i.kind === 'photo' && i.where?.how === 'gps' && worlds.has(i.id) ? [{ at: i.where.at, world: worlds.get(i.id)! }] : [])), routes);

  return {
    parcelId, centre, town,
    get data() { return data; },
    get trouble() { return trouble; },
    get author() { return author; },
    set author(v: string) { author = v.trim().slice(0, 40); },
    get routes() { return routes; },
    get shift() { return shift; },
    get back() { return back?.what ?? null; },
    set, patch, add, make, settle, forgetBack,
    find: (id: string) => data.items.find((i) => i.id === id) ?? null,
    undo() { if (!back || closed) return; const now = filesOf(data); data = back.data; back = null; save(); drop(now); },
    setShift(s: number) { shift = s; set({ ...data, items: settle(data.items) }); },
    /** One drag, or a point chosen. The place found by the machine stays beside it. */
    placeAt(id: string, where: Where) {
      const i = data.items.find((x) => x.id === id);
      if (!i || i.vague) return;
      const moved = !!i.where && !placedByHand(i);
      patch(id, { where, ...(moved && { first: i.where! }) }, i.where ? 'Position déplacée' : 'Position donnée');
    },
    addItem(i: Item) { set({ ...data, items: [...data.items, i] }, 'Élément ajouté'); },
    erase(ids: string[]) { set({ ...data, items: data.items.filter((i) => !ids.includes(i.id)) }, `${ids.length} élément${ids.length > 1 ? 's' : ''} effacé${ids.length > 1 ? 's' : ''}`); },
    /** The true place is forgotten, here and in what « Annuler » would bring back. */
    blurPlace(id: string, by: 50 | 100) {
      const i = data.items.find((x) => x.id === id);
      if (!i?.where) return;
      forgetBack();
      // The corners of a sketch and the line of a count would give the exact place away.
      patch(id, { where: { at: vague(i.where.at, by), how: i.where.how, error: by }, vague: by, first: undefined, dir: undefined, dirBy: undefined, route: undefined, corners: undefined, ink: undefined, ...(i.count && { count: { minutes: i.count.minutes, by: i.count.by } }) });
    },
    /** The pen strokes of a sketch, paper removed. Null when nothing is dark enough. */
    async lift(id: string): Promise<Small | null> {
      const i = data.items.find((x) => x.id === id);
      const bytes = i?.file && (await getPicture(parcelId, i.file));
      if (!bytes) return null;
      const a = await open('+traits', bytes.slice().buffer as ArrayBuffer);
      return 'ok' in a && a.ok.is === 'picture' ? a.ok.small : null;
    },
    async setInk(id: string, corners: LonLat[], where: Where) {
      const ink = await this.lift(id);
      const i = data.items.find((x) => x.id === id);
      if (closed || !i || i.vague) return;
      const asset = ink ? await keepPicture(ink, 'traits.png') : undefined;
      if (!closed) patch(id, { corners, where, ...(asset && { ink: asset }) }, 'Croquis posé sur la carte');
    },
    /** The old pixels are really gone: no « Annuler » for this one. */
    async replacePicture(id: string, s: Small, more: Partial<Item> = {}) {
      const file = await keepPicture(s, 'photo.jpg');
      if (closed) return;
      // Neither in the copy kept for « Annuler ».
      forgetBack();
      const old = data.items.find((i) => i.id === id)?.file;
      patch(id, { file, ...more });
      if (old && safe()) await dropPictures(parcelId, [old], data);
    },
    async addPicture(id: string, f: File): Promise<string> {
      const a = await open(f.name, await f.arrayBuffer());
      if ('no' in a) return a.no;
      if (a.ok.is !== 'picture' || !a.ok.small) return a.ok.is === 'picture' ? HEIC : 'Ce fichier n’est pas une image.';
      const i = data.items.find((x) => x.id === id);
      const clue: Clue = { shot: a.ok.shot, named: a.ok.named };
      const d = dateOf(clue);
      patch(id, { file: await keepPicture(a.ok.small, 'photo.jpg'), faces: undefined, ...(!i?.where && { where: fromFile(clue).where }), ...(!i?.time && d && { time: d.time, timeBy: d.by }) });
      return '';
    },
    picture: (i: Item, which: 'file' | 'ink' = 'file') => (i[which] ? getPicture(parcelId, i[which]!) : Promise.resolve(null)),
    isVoice,
    /** The project under it was replaced: what is on the screen is no longer what is kept. */
    get stale() { return taken(); },
    close() {
      const got = pending;
      pending = [];
      if (got.length) set({ ...data, items: settle([...data.items, ...got]) });
      forgetBack(); closed = true; worker?.terminate(); worker = null;
    },
  };
}
export type Survey = ReturnType<typeof createSurvey>;
