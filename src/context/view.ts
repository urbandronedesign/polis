/** The context maps window: choose a map, a sheet and a scale, then download the SVG or print it at true scale. */

import './context.css';
import type { Geometry } from '../data/apicarto';
import { centroid } from '../data/geometry';
import { clear, el } from '../ui/dom';
import { usesFingers } from '../ui/touch';
import { makeFrame, polygons } from '../volume/frame';
import { fetchContext, type ContextData, type MapBuilding } from './data';
import { printSvg, saveSvg } from './output';
import { boardsOf, sheetOf } from '../map-layers/boards';
import type { ParcelDossier } from '../plu/fetch';
import { cellSize, FORMATS, groundBox, SCALES, toSheet, type Format, type Scale } from './geo';
import { GROUPS } from './themes';
import { NotCovered, type ThemeMap } from './theme';
import { CARD, MAPS, minScaleOf, renderSheet, scalesFor, type MapKind } from './sheet';

export interface ContextMapsOptions {
  /** Parcel outline (lon/lat). Without it, give `lon` and `lat`. */
  parcel?: Geometry;
  lon?: number;
  lat?: number;
  /** Written under each map's title: address, commune, parcel number. */
  label: string;
  codeInsee?: string | null;
  /** Adds the PLU, the trees by species and the contour lines, which need the analysis of the parcel. */
  dossier?: ParcelDossier | null;
  /** Map shown first: its id on the live map. */
  first?: string;
  onClose?: () => void;
}

const kinds = Object.keys(MAPS) as MapKind[];

function describe(b: MapBuilding): string {
  const uses = [b.usage1, b.usage2].filter((u) => u && u !== 'Indifférencié').join(' + ');
  return [
    uses || 'Usage non renseigné',
    b.height && b.height > 0 ? `${b.height.toLocaleString('fr-FR')} m à la gouttière` : 'hauteur non renseignée',
    b.floors && b.floors > 0 ? `${b.floors} niveau${b.floors > 1 ? 'x' : ''} avec le rez-de-chaussée` : 'étages non renseignés',
    b.since ? `construit en ${b.since.slice(0, 4)}` : 'date non renseignée',
  ].join(' · ');
}

/** Opens the maps over the app. Returns a function that closes them. */
export function openContextMaps(o: ContextMapsOptions): () => void {
  const at = o.parcel ? centroid(o.parcel) : o.lon !== undefined && o.lat !== undefined ? [o.lon, o.lat] : null;
  if (!at) throw new Error('Cartes : il faut une parcelle ou un point.');
  const frame = makeFrame(at[0], at[1]);
  const parcel = o.parcel ? polygons(o.parcel, frame) : [];
  // The smallest scale step that leaves the parcel some surroundings.
  const reach = Math.max(0, ...parcel.flatMap((p) => p.ring.flat().map(Math.abs)));
  let kind: MapKind | ThemeMap = 'plein';
  const loaded = new Map<string, { data: unknown; at: Date } | { error: string } | { nowhere: string } | 'waiting'>();
  const keyOf = (m: ThemeMap) => `${m.id} ${format} ${scale}`;
  let format: Format = 'A4';
  let scale: Scale = reach * 2 > groundBox('A4', 2000).y1 ? 5000 : 2000;
  const own = o.dossier ? boardsOf(o.dossier) : { plu: [], environment: [] };
  let data: ContextData | null = null;
  let run = 0;

  const page = el('div', { class: 'cm-page' });
  const readout = el('p', { class: 'cm-read', role: 'status' });
  const groups = [{ name: 'Bâti', maps: kinds as (MapKind | ThemeMap)[] }, ...(own.plu.length ? [{ name: 'PLU', maps: own.plu as (MapKind | ThemeMap)[] }] : []),
    ...GROUPS.map((g) => (g.name === 'Environnement' ? { ...g, maps: [...own.environment, ...g.maps] } : g))];
  const titleOf = (k: MapKind | ThemeMap) => (typeof k === 'string' ? MAPS[k].title : k.title);
  const tabs = el('div', { class: 'cm-tabs', role: 'group', 'aria-label': 'Carte' });
  const themes = el('div', { class: 'cm-tabs', role: 'group', 'aria-label': 'Thème' }, ...(groups.length > 1 ? groups.map((g) => el('button', { class: 'chip', type: 'button', onclick: () => choose(g.maps[0]) }, g.name)) : []));
  /** The scale this map asks for, or the one in use, if the data bear it. */
  function suited(k: MapKind | ThemeMap): Scale {
    const fits = scalesFor(k);
    const best = (typeof k !== 'string' && k.scale) || scale;
    return fits.includes(best) ? best : fits[0];
  }
  function choose(k: MapKind | ThemeMap): void {
    kind = k;
    const next = suited(k);
    if (next !== scale) {
      scale = next;
      scalePick.querySelector('select')!.selectedIndex = SCALES.indexOf(scale);
      void load();
    } else show();
  }
  const pick = <T extends string | number>(label: string, all: readonly T[], now: T, name: (v: T) => string, set: (v: T) => void) => {
    const s = el('select', { class: 'cm-select', onchange: () => { set(all[s.selectedIndex]); void load(); } },
      ...all.map((v) => el('option', { value: v, selected: v === now }, name(v))));
    return el('label', { class: 'cm-field' }, label, s);
  };
  const scalePick = pick('Échelle', SCALES, scale, (v) => `1:${v}`, (v) => { scale = v; });
  const real = el('input', { type: 'checkbox', onchange: () => page.classList.toggle('real', real.checked) });
  const save = el('button', { class: 'btn primary', type: 'button', onclick: () => download() }, 'Télécharger le SVG');
  const print = el('button', { class: 'btn', type: 'button', onclick: () => printSheet() }, 'Imprimer ou PDF');

  const dialog = el('dialog', { class: 'cm', 'aria-labelledby': 'cm-title', onclose: () => { run++; dialog.remove(); o.onClose?.(); } },
    el('header', { class: 'cm-head' },
      el('div', {}, el('h2', { id: 'cm-title' }, 'Cartes de contexte'), el('p', { class: 'muted' }, o.label)),
      el('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Fermer')),
    el('div', { class: 'cm-bar' },
      themes, tabs,
      pick('Feuille', Object.keys(FORMATS) as Format[], format, (v) => v, (v) => { format = v; }),
      scalePick,
      el('label', { class: 'cm-field' }, real, 'Agrandir'),
      el('div', { class: 'cm-out' }, print, save)),
    page, readout);

  const sheet = (indexed = false) => {
    if (!data) return null;
    const base = { format, scale, data, parcel, label: o.label, indexed };
    if (typeof kind === 'string') return renderSheet({ ...base, kind });
    const got = loaded.get(keyOf(kind));
    return got && got !== 'waiting' && 'data' in got ? renderSheet({ ...base, kind: 'theme', theme: { map: kind, ...got } }) : null;
  };

  async function loadTheme(m: ThemeMap): Promise<void> {
    const key = keyOf(m);
    loaded.set(key, 'waiting');
    try {
      const at = new Date();
      loaded.set(key, { data: await m.load({ frame, lon: frame.lon0, lat: frame.lat0, view: groundBox(format, scale), parcel, codeInsee: o.codeInsee ?? null }), at });
    } catch (e) {
      console.warn(m.title, e);
      const err = e as Error;
      loaded.set(key, e instanceof NotCovered ? { nowhere: err.message } : { error: err.name === 'TimeoutError' ? 'le service ne répond pas' : err instanceof TypeError ? 'connexion impossible' : err.message });
    }
    if (dialog.isConnected && kind === m && key === keyOf(m)) show();
  }

  function show(): void {
    const group = groups.find((g) => g.maps.includes(kind))!;
    const had = tabs.contains(document.activeElement) ? [...tabs.children].indexOf(document.activeElement!) : -1;
    const fits = scalesFor(kind);
    [...scalePick.querySelectorAll('option')].forEach((x, i) => { x.disabled = !fits.includes(SCALES[i]); });
    scalePick.title = fits.length < SCALES.length ? `Cette donnée se lit au 1:${minScaleOf(kind).toLocaleString('fr-FR')} ou de plus loin.` : '';
    [...themes.children].forEach((b, i) => { b.classList.toggle('on', groups[i] === group); b.setAttribute('aria-pressed', String(groups[i] === group)); });
    tabs.replaceChildren(...group.maps.map((k) => el('button', { class: k === kind ? 'btn on' : 'btn', type: 'button', 'aria-pressed': String(k === kind), onclick: () => choose(k) }, titleOf(k))));
    if (had >= 0) (tabs.children[had] as HTMLElement | undefined)?.focus();
    if (typeof kind !== 'string' && data && !loaded.has(keyOf(kind))) void loadTheme(kind);
    const svg = sheet(true);
    save.disabled = print.disabled = !svg;
    readout.textContent = '';
    if (svg) {
      page.innerHTML = svg;
      if (typeof kind !== 'string') readout.textContent = kind.read ? `${usesFingers() ? 'Touchez' : 'Passez sur'} la carte pour lire ses données.` : '';
      else if (kind !== 'rues' && kind !== 'densite') readout.textContent = `${usesFingers() ? 'Touchez' : 'Passez sur'} un bâtiment pour lire ses données.`;
      return;
    }
    clear(page);
    if (!data) return void page.append(el('p', { class: 'cm-state' }, 'Récupération des bâtiments, des rues et de l’eau auprès de l’IGN…'));
    if (typeof kind !== 'string') {
      const m = kind;
      const got = loaded.get(keyOf(m));
      if (!got || got === 'waiting') return void page.append(el('p', { class: 'cm-state', role: 'status' }, `${m.title} : récupération des données…`));
      if ('nowhere' in got) {
        return void page.append(el('div', { class: 'cm-state', role: 'status' },
          el('p', {}, `${m.title} : pas de carte ici.`), el('p', { class: 'muted' }, `${got.nowhere} Cela ne dit rien de la situation sur place.`)));
      }
      page.append(el('div', { class: 'cm-state', role: 'alert' },
        el('p', {}, `${m.missing} (${'error' in got ? got.error : ''}).`),
        el('p', { class: 'muted' }, 'La carte n’est pas dessinée : un vide y serait faux.'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => { loaded.delete(keyOf(m)); show(); } }, 'Réessayer')));
      return;
    }
    const failed = data[MAPS[kind].needs];
    page.append(el('div', { class: 'cm-state', role: 'alert' },
      el('p', {}, `${MAPS[kind].needs === 'streets' ? 'Rues : non récupérées' : 'Bâtiments : non récupérés'} (${failed.ok ? '' : failed.error}).`),
      el('p', { class: 'muted' }, 'La carte n’est pas dessinée : un vide y serait faux.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => void load() }, 'Réessayer')));
  }

  async function load(): Promise<void> {
    const mine = ++run;
    data = null;
    show();
    const got = await fetchContext(frame, groundBox(format, scale), cellSize(scale));
    if (mine !== run) return;
    data = got;
    show();
  }

  page.addEventListener('pointerover', (e) => {
    if (typeof kind !== 'string') return;
    const i = (e.target as Element).getAttribute?.('data-i');
    if (i && data?.buildings.ok) readout.textContent = describe(data.buildings.items[Number(i)]);
  });

  const readAt = (e: PointerEvent) => {
    if (typeof kind === 'string' || !kind.read) return;
    const got = loaded.get(keyOf(kind));
    const svg = page.querySelector('svg');
    const m = svg?.getScreenCTM();
    if (!m || !got || got === 'waiting' || !('data' in got)) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const [cx, cy] = toSheet(format, scale)([0, 0]);
    const p: [number, number] = [((at.x - cx) * scale) / 1000, ((cy - at.y) * scale) / 1000];
    const v = groundBox(format, scale);
    if (p[0] > v.x0 && p[0] < v.x1 && p[1] > v.y0 && p[1] < v.y1) readout.textContent = kind.read(got.data, p);
  };
  page.addEventListener('pointermove', readAt);
  page.addEventListener('pointerdown', readAt); // a finger that taps does not move

  const fileName = () => `${titleOf(kind)}-${o.label}-${scale}-${format}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 90);

  function download(): void {
    const svg = sheet();
    if (svg) saveSvg(svg, fileName());
  }

  function printSheet(): void {
    const svg = sheet();
    if (svg) printSvg(svg, fileName(), format, dialog);
  }

  document.body.append(dialog);
  dialog.showModal();
  const start = o.first && groups.flatMap((g) => g.maps).find((m) => (typeof m === 'string' ? CARD[m] : m.id) === sheetOf(o.first!));
  if (start) {
    kind = start;
    scale = suited(start);
    scalePick.querySelector('select')!.selectedIndex = SCALES.indexOf(scale);
  }
  void load();
  return () => dialog.close();
}
