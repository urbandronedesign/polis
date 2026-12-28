/**
 * Data on the 3D model: one theme at a time. The one entry point for the workshop: `attach`, then `setSite` each time
 * the buildings, the ground or the style of the view change.
 */

import { fetchContext, type ContextData, type MapBuilding } from '../context/data';
import { NotCovered } from '../context/theme';
import { inAny } from '../context/themes/risques/shapes';
import type { Poly } from '../context/geo';
import { scaleText } from '../map-layers/catalog';
import { VEIL } from '../map-layers/render';
import { settled, square, type Loaded, type Place } from '../map-layers/model';
import { layerById } from '../map-layers/registry';
import { loadShared } from '../map-layers/shared';
import { describeBuilding, undated } from '../map-layers/themes';
import type { ParcelDossier } from '../plu/fetch';
import { createPress, isTouch } from '../ui/touch';
import { polygons, type Frame, type Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import { fetchGround, type Ground, type Neighbour, type Site3D } from '../volume/site3d';
import { inside } from '../volume/shape';
import type { createTransit } from '../volume/transit';
import { blocksOf, type Block } from './blocks';
import { fly, overlook, widen } from './camera';
import { groundMarks, withKey as keyed, type Names } from './export';
import { countRows, dated, swatchOf, type Legend } from './legend';
import { meets, paintGround, type Surface } from './paint';
import { createNames } from './names';
import { createPanel, type View } from './panel';
import { createLayer } from './scene';
import { CELL, slopeClass, slopes, SLOPES } from './slope';
import { EXTENTS, offered, SLOPE, themeById, type Extent, type Theme } from './themes';

/** What the main map asks for too: one answer for both. */
const REACH = 600;
const FAR_GRID = 201; // one altitude every 5 m
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });

export interface Options {
  frame: Frame;
  stage: Stage3D;
  /** Holds the strip under the views. */
  views: HTMLElement;
  dossier: ParcelDossier;
  transit: ReturnType<typeof createTransit>;
  /** A tool is waiting for a click: it is not for a reading. */
  busy(): boolean;
  /** Something of the project is picked: its handles stand where the parcel's name is written. */
  picked?(): boolean;
  /** A theme goes on: other colours leave the model. */
  onTheme(): void;
}
/** What the workshop shows: all it knows, and which of the buildings stand in the view. */
export interface Shown { site: Site3D | null; shown(n: Neighbour): boolean; card: boolean }

export function attach(o: Options) {
  const { stage, frame } = o;
  const place: Place = { frame, parcel: polygons(o.dossier.parcel.geometry, frame), codeInsee: o.dossier.parcel.codeInsee, dossier: o.dossier, site: null };
  const themes = offered(place.codeInsee);
  const layer = createLayer(stage);
  let closed = false;
  let run = 0;
  let theme: Theme | null = null;
  let extent: Extent = 'site';
  let veil = VEIL;
  let state: View['state'] = 'loading';
  let why = '';
  let now: Shown = { site: null, shown: () => true, card: false };
  let context: ContextData | null = null;
  /** Kept once received; forgotten when it failed, so that the next theme asks again. */
  let farGround: Promise<Ground | null> | null = null;
  const wideGround = () => {
    if (farGround) return farGround;
    const mine = fetchGround(frame, EXTENTS.quartier, FAR_GRID).catch(() => null).then((g) => { if (!g && farGround === mine) farGround = null; return g; });
    farGround = mine;
    return mine;
  };
  /** What is drawn. */
  let on: { theme: Theme; extent: Extent; far: Ground | null; near: Ground; surface: Surface | null; got: Loaded | null; blocks: Block[]; legend: Legend; /** Its colours are gone: another theme is on its way. */ stale?: true } | null = null;
  const legendNow = () => (on && !on.stale ? on.legend : null);
  let reading: string | null = null;

  const panel = createPanel(stage.host, o.views, {
    theme: choose, veil: setVeil, extent: setExtent, retry: () => void load(),
    transport: (want) => { o.transit.set(want); draw(); },
    unread: () => { read(null); },
  });
  function draw(): void {
    panel.draw({ themes, theme, state, why, extent, veil, legend: legendNow(), reading, transport: o.transit.on });
  }
  const names = createNames(stage.host);

  // --- the wide view: how one goes there and back ----------------------------
  let away: { narrow(): void; back: [typeof stage.camera.position, typeof stage.orbit.target] } | null = null;
  let halt = () => {};
  function setWide(half: number | null, steep = false): void {
    o.transit.setHole(half ?? EXTENTS.site);
    layer.spread(half);
    layer.setMast(!on ? 0 : half ? 60 : 38);
    if (half && !away) {
      away = { narrow: widen(stage), back: [stage.camera.position.clone(), stage.orbit.target.clone()] };
      halt();
      halt = fly(stage, ...overlook(stage, half, steep));
    } else if (!half && away) {
      halt();
      const { narrow, back } = away;
      away = null;
      halt = fly(stage, ...back);
      // Only once there: a nearer limit would make the view jump.
      window.setTimeout(narrow, 350);
    }
  }

  // --- choosing --------------------------------------------------------------
  function choose(id: string): void {
    const next = themeById(id) ?? null;
    if (next === theme) return;
    theme = next;
    reading = null;
    panel.say(null, 0, 0);
    layer.setMark(null);
    if (next) {
      if (!next.extents.includes(extent)) extent = next.extents[0];
      o.onTheme();
      void load();
      return;
    }
    run++;
    drop();
    draw();
  }
  function drop(): void {
    on = null;
    layer.clear();
    names.set([]);
    o.transit.setBeneath(false);
    setWide(null);
    panel.say(null, 0, 0);
    stage.render();
  }
  /** The model turns white at once: colours and legend of the last theme must not pass for the next one's. */
  function pale(): void {
    names.set([]);
    if (!on || on.stale) return;
    on.stale = true;
    layer.setLook(null, 2, veil);
    layer.setMark(null);
    picture();
    stage.render();
  }
  function setExtent(e: Extent): void {
    if (e === extent) return;
    extent = e;
    reading = null;
    panel.say(null, 0, 0);
    layer.setMark(null);
    void load();
  }
  function setVeil(v: number): void {
    veil = v;
    if (on && !on.stale) { picture(); look(); on.legend = legendOf(on); stage.render(); }
    draw();
  }

  const failed = (what: string, e: unknown): string => {
    const x = e as Error;
    return `${what} (${x.name === 'TimeoutError' ? 'le service ne répond pas' : x instanceof TypeError ? 'connexion impossible' : x.message}).`;
  };
  async function load(): Promise<void> {
    const mine = ++run;
    const t = theme;
    if (!t) return;
    const wide = extent === 'quartier';
    state = 'loading';
    pale();
    draw();
    const stop = (s: View['state'], text: string) => { if (closed || mine !== run) return; drop(); state = s; why = text; draw(); };
    const { site } = now;
    if (!site) return; // `setSite` calls again
    if (!site.ground) return stop('failed', 'Terrain non récupéré : sans lui, ce thème ne peut pas être posé sur la maquette.');
    try {
      const l = layerById(t.id);
      const [around, got, far] = await Promise.all([
        fetchContext(frame, square(REACH), 0),
        t.form === 'sol' && l ? loadShared(l, place, square(l.reach)) : null,
        wide ? wideGround() : null,
      ]);
      if (closed || mine !== run) return;
      context = around;
      if ((wide || t.form === 'batiments') && !around.buildings.ok) return stop('failed', `Bâtiments : non récupérés (${around.buildings.error}).`);
      if (wide && !far) return stop('failed', 'Terrain au-delà de 200 m : non récupéré, le service de l’IGN ne répond pas.');
      if (got && got.drawing.lost && !got.drawing.fills.length) return stop('failed', got.drawing.lost);
      if (got && settled(got).is === 'empty') return stop('empty', '');
      build(t, extent, far, got);
      state = 'ready';
      draw();
    } catch (e) {
      if (e instanceof NotCovered) stop('uncovered', e.message);
      else stop('failed', failed(layerById(t.id)?.missing ?? 'Thème non récupéré', e));
    }
  }

  // --- drawing ---------------------------------------------------------------
  const buildings = (): MapBuilding[] => (context?.buildings.ok ? context.buildings.items : []);
  function build(t: Theme, e: Extent, far: Ground | null, got: Loaded | null): void {
    const { site, shown, card } = now;
    const near = site!.ground!;
    const surface: Surface | null = got ? { kind: 'dessin', drawing: got.drawing }
      : t.id === SLOPE ? { kind: 'grille', grid: slopes(near, underOf(site!.neighbours)), classes: SLOPES, of: slopeClass } : null;
    const blocks = blocksOf({ neighbours: site!.neighbours, shown, card }, buildings(), far);
    const next = { theme: t, extent: e, far, near, surface, got, blocks };
    on = { ...next, legend: legendOf(next) };
    layer.setGround(near, far);
    layer.setBlocks(blocks, card);
    look();
    layer.setMark(null);
    picture();
    o.transit.setBeneath(true);
    names.set(t.names && got ? got.drawing.marks.filter((m) => Math.max(...m.at.map(Math.abs)) < EXTENTS[e] - 5).map((m) => ({ mark: m, up: topAt(m.at, blocks) })) : []);
    setWide(far ? far.half : null, t.form === 'sol');
    stage.render();
  }
  /** Height over the zero of the view: on the roof when a building stands there, so that no wall hides the text. */
  const topAt = (p: Pt, blocks: Block[]): number => {
    const b = blocks.find((x) => inside(p, x.ring) && !x.holes.some((h) => inside(p, h)));
    return (b && Number.isFinite(b.base) ? b.base + (b.height ?? 0) : layer.heightAt(p)) + 1 - stage.datum();
  };
  function look(): void {
    const t = on!.theme;
    layer.setLook(t.of ? { classes: t.classes!, of: t.of } : null, on!.far ? 5 : 2, veil);
  }
  /** Buildings by squares of 25 m: asked 50 000 times for the slope. */
  function underOf(all: Neighbour[]): (p: Pt) => boolean {
    const S = 25;
    const by = new Map<string, Neighbour[]>();
    for (const n of all) {
      const [xs, ys] = [n.ring.map((p) => Math.floor(p[0] / S)), n.ring.map((p) => Math.floor(p[1] / S))];
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) by.set(`${x} ${y}`, [...(by.get(`${x} ${y}`) ?? []), n]);
    }
    return (p) => by.get(`${Math.floor(p[0] / S)} ${Math.floor(p[1] / S)}`)?.some((n) => inside(p, n.ring) && !n.holes.some((h) => inside(p, h))) ?? false;
  }
  function picture(): void {
    if (!on) return;
    const half = EXTENTS[on.extent];
    layer.setPicture(paintGround(half, 2048, {
      streets: context?.streets.ok ? context.streets.items : [], water: context?.water.ok ? context.water.items : [],
    }, on.stale ? null : on.surface, veil));
  }

  const mean = (z: number[]) => z.reduce((s, v) => s + v, 0) / z.length;
  function legendOf({ theme: t, extent: e, surface, got, blocks, near }: Omit<NonNullable<typeof on>, 'legend'>): Legend {
    const side = e === 'site' ? '400 m' : '1 km';
    const notes = [
      ...(context && !context.streets.ok ? ['Rues non récupérées : elles ne sont pas dessinées.'] : []),
      ...(e === 'quartier' ? ['Arbres et toits en pente : seulement à moins de 200 m de la parcelle. Plus loin, les bâtiments sont des blocs simples.'] : []),
    ];
    const own = 'Volume bleu : votre projet, pas une donnée.';
    if (t.of) {
      // One building may have several parts: counted once.
      const all = [...new Set(blocks.map((b) => b.of).filter((b): b is MapBuilding => !!b))];
      const lost = blocks.filter((b) => !b.of).length;
      const counts = new Map<string, number>();
      for (const b of all) counts.set(t.of(b), (counts.get(t.of(b)) ?? 0) + 1);
      if (lost) counts.set('inconnu', (counts.get('inconnu') ?? 0) + lost);
      const map = layerById(t.id)!;
      const at = context!.buildings.ok ? context!.buildings.at : new Date();
      return {
        title: t.title, warn: t.warn, colour: COLOUR, sub: dated({ 'bati-usages': 'Couleur : usage du bâtiment. Chiffre : nombre de bâtiments', 'bati-hauteurs': 'Couleur : hauteur du sol à la gouttière, en mètres. Chiffre : nombre de bâtiments', 'bati-epoques': 'Couleur : année de construction. Chiffre : nombre de bâtiments' }[t.id] ?? 'Nombre de bâtiments', t.year, at),
        rows: countRows(t.classes!, counts, veil), total: t.id === 'bati-epoques' ? undated(all) : undefined, grain: t.grain, source: map.source,
        at, counted: `Bâtiments comptés dans le carré de ${side} dessiné.`,
        notes: [scaleText(t.id), own, ...notes],
      };
    }
    if (surface?.kind === 'grille') {
      const { grid } = surface;
      const counts = new Map<string, number>();
      const here: number[] = [];
      grid.z.forEach((v, i) => {
        counts.set(slopeClass(v), (counts.get(slopeClass(v)) ?? 0) + 1);
        const p: Pt = [grid.x0 + (i % grid.w) * CELL, grid.y0 - Math.floor(i / grid.w) * CELL];
        if (!Number.isNaN(v) && inAny(p, place.parcel)) here.push(v);
      });
      const known = grid.z.length - (counts.get('inconnu') ?? 0);
      return {
        title: t.title, warn: t.warn, sub: dated('Couleur : pente en % (mètres de dénivelé pour 100 m). Chiffre : part du sol visible', 'date du relevé non donnée', new Date()),
        rows: SLOPES.map((c) => ({ label: c.label, value: c.unknown ? '' : share(counts.get(c.id) ?? 0, known), swatch: swatchOf({ c, value: '' }, veil) })),
        total: here.length ? `Sol libre de la parcelle : pente moyenne d’environ ${fr(mean(here))} %` : 'Parcelle entièrement bâtie : pente non déterminée',
        grain: t.grain, source: `Calcul de Polis sur les altitudes de l’IGN (${near.source}), Licence Ouverte 2.0`, at: new Date(),
        counted: `Parts comptées dans le carré de ${side} dessiné.`, notes: [own, ...notes],
      };
    }
    const d = got!.drawing;
    const map = layerById(t.id)!;
    // The sheets speak of their own map: here the figures cover more ground than the model shows.
    const square1 = `un carré de ${fr((d.side ?? 2 * map.reach) / 1000, 1)} km`;
    const here = (s: string) => s.replace(/^Sur la carte/, `Dans ${square1}`).replace(/ sur la carte/g, ` dans ${square1}`).replace(/ de la carte/g, ` d’${square1}`);
    return {
      title: t.title, warn: t.warn, sub: dated(here(d.legend ?? ''), d.period ?? t.year, got!.at), rows: d.rows.map((r) => ({ label: r.c.label, value: r.value, swatch: swatchOf(r, veil, d.k ?? 1) })), total: d.total && here(d.total), nothing: meets(d, EXTENTS[e]) ? undefined : `Rien de ce thème dans le carré de ${side} dessiné : la légende décrit les alentours.`, advice: t.advice, grain: t.grain,
      source: `${(got!.source ?? map.source).replace(/\.$/, '')}${got!.date ? `. Document du ${got!.date}` : ''}`, at: got!.at,
      counted: `Chiffres comptés dans ${square1} de côté, autour de la parcelle.`,
      notes: [...(d.lost ? [d.lost] : []), ...d.notes, scaleText(t.id), own, ...notes],
    };
  }

  // --- reading ---------------------------------------------------------------
  type Read = { text: string; mark: Parameters<typeof layer.setMark>[0] };
  function valueAt(x: number, y: number): Read | null {
    if (!on || on.stale) return null;
    const hit = layer.pick(x, y);
    if (!hit) return null;
    const { theme: t, got, surface, blocks } = on;
    const block = hit.on === 'bati' ? blocks.find((b) => inside(hit.at, b.ring) && !b.holes.some((h) => inside(hit.at, h))) : undefined;
    if (t.of) {
      if (!block) return null;
      return { text: block.of ? describeBuilding(block.of) : 'Bâtiment sans fiche', mark: { ring: block.ring, top: (Number.isFinite(block.base) ? block.base : layer.heightAt(block.ring[0])) + (block.height ?? 0.2) } };
    }
    // A street or a point value says nothing of the building that hides it.
    if (hit.on === 'bati' && (!t.zone || !block)) return null;
    if (surface?.kind === 'grille') {
      const { grid: g } = surface;
      const [c, r] = [Math.round((hit.at[0] - g.x0) / g.cell), Math.round((g.y0 - hit.at[1]) / g.cell)];
      const v = c >= 0 && r >= 0 && c < g.w && r < g.h ? g.z[r * g.w + c] : NaN;
      return { text: Number.isNaN(v) ? 'Pente non déterminée ici' : `Pente d’environ ${fr(v)} % (moyenne sur 15 m)`, mark: { at: hit.at } };
    }
    const said = got?.read?.(hit.at, 6);
    if (!said) return null;
    const cell = got!.drawing.edges ? cellAt(got!.drawing.fills.flatMap((f) => f.polys), hit.at) : undefined;
    return { text: said.text, mark: cell ? { ring: cell.ring } : { at: hit.at } };
  }
  const cellAt = (all: Poly[], p: Pt) => all.find((q) => inside(p, q.ring));
  function read(r: Read | null): void {
    reading = r?.text ?? null;
    layer.setMark(r?.mark ?? null);
    draw();
  }

  let asked = 0;
  const { canvas } = stage;
  const say = (e: PointerEvent, pin: boolean) => {
    const got = valueAt(e.clientX, e.clientY);
    const b = canvas.getBoundingClientRect();
    panel.say(got?.text ?? null, e.clientX - b.left, e.clientY - b.top);
    if (pin && (got || reading)) read(got);
  };
  const move = (e: PointerEvent) => {
    cancelAnimationFrame(asked);
    if (!on || isTouch(e)) return;
    if (e.buttons || o.busy()) return panel.say(null, 0, 0);
    asked = requestAnimationFrame(() => { if (!closed) say(e, false); });
  };
  const leave = (e: PointerEvent) => { if (isTouch(e)) return; cancelAnimationFrame(asked); panel.say(null, 0, 0); };
  const press = createPress();
  const down = (e: PointerEvent) => { press.down(e, !!on && !o.busy()); if (isTouch(e)) panel.say(null, 0, 0); };
  const up = (e: PointerEvent) => { if (press.up(e) && on) say(e, true); };
  canvas.addEventListener('pointermove', move, { passive: true });
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  // The layer of the lines names the parcel itself.
  const stopDrawing = stage.onDraw(() => {
    panel.parcelAt(o.transit.on ? null : layer.mastTop(), !!o.picked?.());
    names.lay(layer.project);
  });

  o.transit.onChange(draw);
  draw();
  return {
    /** Panel section. */
    root: panel.root,
    /** Buildings, ground, roofs or style of the 3D view have changed. After the scene has been drawn anew. */
    setSite(next: Shown): void {
      const first = !now.site && next.site;
      now = next;
      if (!theme) return;
      if (on && now.site?.ground) {
        const { theme: t, extent: e, far, got } = on;
        if (t === theme && e === extent && !on.stale) build(t, e, far, got);
      } else if (first || state === 'loading') void load();
    },
    /** '' for none. */
    set(id: string): void { choose(id); },
    setExtent,
    get theme() { return theme?.id ?? ''; },
    /** Before a picture: hides what was pointed at. Call the answer to bring it back. */
    hush(): () => void { layer.setMark(null); return () => { if (reading) read(null); }; },
    /** An exported picture with its legend, sources and names. Unchanged without theme or lines. */
    async withKey(blob: Blob | null): Promise<Blob | null> {
      const key = o.transit.key();
      if (!blob || (!on && !key)) return blob;
      const plates: Names[] = key?.labels ? [...key.labels] : [];
      const [top, box] = [layer.mastTop(), panel.parcelBox()];
      if (top && box && !key) plates.push({ x: top[0] - box.w / 2, y: top[1] - box.h, w: box.w, h: box.h, title: 'Votre parcelle', site: true, lines: [], value: '' });
      const [w, h] = [stage.host.clientWidth, stage.host.clientHeight];
      return keyed(blob, { legend: legendNow(), names: plates, tags: names.shown(), ground: groundMarks(layer, w, h), width: w, lines: key?.lines ?? [], words: key?.text ?? '' });
    },
    /** For browser tests. */
    state: () => ({ theme: theme?.id ?? '', extent, state, why, reading, legend: legendNow() ?? undefined, names: names.shown().map((x) => x.text), size: layer.size, themes: themes.map((t) => t.id), valueAt: (x: number, y: number) => valueAt(x, y)?.text ?? null }),
    dispose(): void {
      closed = true;
      run++;
      cancelAnimationFrame(asked);
      halt();
      stopDrawing();
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      layer.dispose();
      names.dispose();
      panel.dispose();
    },
  };
}
const share = (n: number, all: number): string => (n && n / all < 0.01 ? '< 1 %' : `${fr((100 * n) / (all || 1))} %`);
const COLOUR = 'Lisez la couleur sur le toit : un mur ou une ombre est à peine plus foncé, sans changer de classe.';
