/**
 * « Relevé de terrain »: what students bring back, on the main map. The one entry point for main.ts:
 * `mountField` once, then `entry` each time the Site panel is drawn again.
 */

import './field.css';
import type { ParcelMap } from '../map/map';
import { centroid } from '../data/geometry';
import type { ParcelDossier } from '../plu/fetch';
import { el } from '../ui/dom';
import { createCard } from './card';
import { createFieldMap } from './map';
import type { Item } from './model';
import { createPanel } from './panel';
import { sayMany } from './show';
import { createSurvey } from './survey';
import { loadField } from './store';

export interface FieldHost {
  stage: HTMLElement; map: ParcelMap;
  /** May the survey of this parcel be opened now? The answer false has already asked the person whose project it is. */
  allow?(parcelId: string): boolean;
}

export function mountField(host: FieldHost) {
  let open: { parcel: string; stale(): boolean; close(): void; take(f: File[]): Promise<void>; state(): unknown } | null = null;
  let entries: HTMLElement | null = null;
  let last: ParcelDossier | null = null;

  function start(d: ParcelDossier): void {
    const id = d.parcel.id;
    if (open?.parcel === id) return;
    open?.close();
    const urls = new Map<string, Promise<string | null>>();
    const url = (i: Item, which: 'file' | 'ink') => {
      const a = i[which];
      if (!a) return Promise.resolve(null);
      let u = urls.get(a.sha256);
      // The type is given by us, never by the file: a picture is an image and nothing else.
      if (!u) urls.set(a.sha256, u = survey.picture(i, which).then((b) => (b ? URL.createObjectURL(new Blob([b as BlobPart], { type: a.name.startsWith('voix') ? `audio/${a.name.split('.').pop()}` : which === 'ink' ? 'image/png' : 'image/jpeg' })) : null), () => null));
      return u;
    };
    let card: string | null = null;
    const survey = createSurvey(id, centroid(d.parcel.geometry) as [number, number], d.parcel.commune ?? '', () => { panel.draw(); write(); });
    const map = createFieldMap({
      map: host.map, url,
      onOpen: (x) => { if (panel.touched(x)) return; card = x; if (panel.state.open) panel.open(x); else redraw(); },
      onMove: (x, at, error) => survey.placeAt(x, { at, how: 'main', error }),
    });
    const redraw = () => {
      const all = panel.shown();
      const now = panel.state.open ?? card;
      map.show(all, { layer: panel.chosen(), cones: panel.state.cones, inks: panel.state.inks, density: panel.state.density, chosen: now, brush: !!panel.state.brush });
      reading.show(panel.state.open ? null : all.find((i) => i.id === card) ?? null, all);
    };
    const reading = createCard({ url, edit: (x) => { card = null; panel.open(x); }, close: () => { card = null; redraw(); }, open: (x) => { card = x; redraw(); } });
    const panel = createPanel({ survey, map, url, redraw, close: () => close() });
    document.body.append(panel.root);
    host.stage.append(reading.root);
    document.documentElement.classList.add('fd-open');
    function close(): void {
      document.documentElement.classList.remove('fd-open');
      panel.dispose();
      reading.root.remove();
      map.dispose();
      survey.close();
      urls.forEach((u) => void u.then((x) => x && URL.revokeObjectURL(x)));
      open = null;
      write();
    }
    open = { parcel: id, stale: () => survey.stale, close, take: panel.take, state: () => ({ data: survey.data, shift: survey.shift, panel: panel.state }) };
    panel.draw();
  }

  function write(): void {
    if (!entries || !last) return;
    const d = last;
    const got = loadField(d.parcel.id);
    const n = got?.items.length ?? 0;
    entries.replaceChildren(
      el('h3', { class: 'eyebrow' }, 'Relevé de terrain'),
      el('p', {}, got === null ? 'Le relevé gardé ici ne peut pas être lu.' : n ? `${sayMany(got.items)}.` : 'Vos photos, croquis, comptages et entretiens, placés sur la carte.'),
      el('button', { type: 'button', class: 'btn', 'data-field': 'open', onclick: () => { if (host.allow?.(d.parcel.id) !== false) start(d); } }, n ? 'Ouvrir le relevé' : 'Commencer le relevé'));
  }

  return {
    /** Puts the way in at the end of the Site panel. Another parcel closes the survey that was open. */
    entry(dock: HTMLElement, d: ParcelDossier): void {
      if (open && (open.parcel !== d.parcel.id || open.stale())) open.close();
      last = d;
      entries = el('section', { class: 'fd-entry', 'aria-label': 'Relevé de terrain' });
      const next = dock.querySelector('.dock-next');
      if (next) next.before(entries); else dock.append(entries);
      write();
    },
    /** The project was opened or replaced: what is shown is read again. */
    reload(): void { if (open && last) { open.close(); start(last); } else write(); },
    close: () => open?.close(),
    state: () => open?.state() ?? null,
    take: (f: File[]) => open?.take(f),
  };
}
export type Field = ReturnType<typeof mountField>;
