/** 2D plan (SVG, metres, north up). Reads the model; edits go back through it. */

import { byId, ownChange, pushWall, ringsOf, type Block } from './blocks';
import { groundOf, ridgesOf } from './shaped';
import { isTouch, leapt, path, rests, slop } from '../ui/touch';
import { edge } from './shape';
import { moveBy } from './edits';
import { filetKindOf, filetLine } from './filets';
import { togglePick } from './commands';
import { idsOf } from './ops';
import { testLevels, type Model } from './model';
import { leftBy, type Ask } from './recul';
import type { Pt } from './frame';
import type { Ground, Site3D } from './site3d';
import type { SunGrid } from './sunhours';
import { modelLayers, projectLayers, type DrawnModel, shadeGroup, siteLayers } from './drawings';
import type { Decor, Tree } from './maquette';
import type { Solid } from './shade';
import { allowedCut, axes, crossings, pullEnd, type Cut } from './section';
import { keyOf, treeMarks } from './tree-draw';
import { coveredBy, plantsOf, sizeOf } from './plant';
import { planterOf } from './plant-tool';
import { lieOf } from './pitch';

/** What the plan masse needs besides the project. */
export interface PlanArt { solids: Solid[]; decor: Decor; trees: Tree[]; sun: [number, number, number]; models: DrawnModel[]; codes: Map<string, string>; pick: string | null; winter: boolean; roots: boolean }

export interface PlanData {
  parcel: Pt[];
  /** Every ring of it: its other parts, and other people's land inside. */
  land?: Pt[][];
  site: Site3D | null;
  /** The ground shadows fall on: the finished one where the project stands on it. */
  soil?(): Ground | null;
  filets: { line: Pt[]; name: string }[];
  /** Limits marked « voie » or « séparative » (recul-panel.ts), and the distances asked there. */
  recul?: { asks(): Ask[] | null; kindOf(side: number): 'voie' | 'voisin' | null; marking(): boolean; tap(side: number): void };
  /** « Plusieurs » is on: a volume touched is added to those picked. */
  many?(): boolean;
}

const NS = 'http://www.w3.org/2000/svg';
const fmt = (n: number) => n.toFixed(2).replace('.', ',');

/** Pixels: under this, the gaps of the finest line (hachure, a third of its width) close up. */
export const FILET_PX = 5;

export function createPlan(host: HTMLElement, model: Model, data: PlanData, onHover: (p: Pt | null, x: number, y: number) => void) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'vplan');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Plan 2D : parcelle, voisins et bâtiment projeté. Les murs se modifient aussi dans le panneau.');
  const back = document.createElementNS(NS, 'g');
  const front = document.createElementNS(NS, 'g');
  // Drawn once in metres, then only moved and scaled with the view.
  const art = document.createElementNS(NS, 'g');
  art.setAttribute('class', 'p-art');
  const over = document.createElementNS(NS, 'g');
  // Trees by themselves: the detail of a crown depends on the zoom.
  const woods = document.createElementNS(NS, 'g');
  woods.setAttribute('class', 'p-art');
  front.setAttribute('class', 'p-front');
  svg.append(art, back, woods, front, over);
  let cut: { line: Cut; moved(line: Cut): void } | null = null;
  /** The section line: ends to pull, line to slide, arrows towards what is seen. */
  function drawCut(): void {
    over.replaceChildren();
    if (!cut) return;
    const { a, b } = cut.line;
    const { look } = axes(cut.line);
    const line = { x1: X(a), y1: Y(a), x2: X(b), y2: Y(b) };
    add(over, 'line', { ...line, class: 'p-cut-halo' });
    add(over, 'line', { ...line, class: 'p-cut' });
    add(over, 'line', { ...line, class: 'p-cut-grab', 'data-cut': 'line' });
    for (const [end, p, name] of [['a', a, 'A'], ['b', b, 'A’']] as const) {
      const [x, y] = [X(p), Y(p)];
      const [dx, dy] = [look[0] * 24, -look[1] * 24];
      add(over, 'path', { d: `M${x + dx} ${y + dy}L${x - dy * 0.34} ${y + dx * 0.34}L${x + dy * 0.34} ${y - dx * 0.34}Z`, class: 'p-cut-arrow' });
      add(over, 'circle', { cx: x, cy: y, r: 11, class: 'p-cut-end', 'data-cut': end });
      add(over, 'text', { x, y: y + 4, class: 'p-cut-name' }, name);
    }
  }
  host.append(svg);
  const planter = planterOf(model);

  let map: { grid: SunGrid; url: string } | null = null;
  let look: PlanArt | null = null;
  let still: ReturnType<typeof siteLayers> | null = null;
  let brought: ReturnType<typeof modelLayers> | null = null;
  /** The sun map needs the plain plan: two readings of the ground would mix. */
  const artOn = () => !!look && !map;
  const soil = (): Ground | null => data.soil?.() ?? data.site?.ground ?? null;
  const pen = (mm: number) => String(+(mm * 3.2).toFixed(2));
  function drawArt(): void {
    if (!artOn() || !still || !brought) return art.replaceChildren();
    const p = projectLayers(model.project, look!.solids, soil(), look!.sun, pen);
    art.innerHTML = still.base + shadeGroup(still.ground + p.ground + brought.ground) + still.roofs + still.ridges + shadeGroup(still.roofShade + p.roofShade + brought.roofShade) + brought.body + p.body;
  }
  const placeArt = () => { for (const g of [art, woods]) g.setAttribute('transform', `matrix(${scale} 0 0 ${-scale} ${X([0, 0])} ${Y([0, 0])})`); };
  let woodsAt = 0;
  /** Trunks are 3.4 px wide at any zoom; crowns from 7 px of radius. */
  function drawWoods(): void {
    woodsAt = artOn() ? scale : 0;
    woods.innerHTML = artOn() ? treeMarks(look!.trees, { line: 1.25, thin: { line: 0.8, opacity: 0.6 }, dot: Math.max(0.2, 1.7 / scale), least: 7 / scale, pick: look!.pick, roots: look!.roots ? '4 3' : undefined }) : '';
  }
  /** Codes in the crowns wide enough to hold one, on screen. */
  function drawCodes(): void {
    if (!artOn() || !look!.codes.size) return;
    for (const t of look!.trees) {
      const [x, y] = [X(t.at), Y(t.at)];
      if (t.planted || !t.crown || t.crown.radius * scale < 20 || x < 0 || y < 0 || x > w || y > h || (look!.pick && keyOf(t) !== look!.pick)) continue;
      add(back, 'text', { x, y: y - 6, class: 'p-note p-tree' }, look!.codes.get(keyOf(t)) ?? '');
    }
  }
  let cx = 0;
  let cy = 0;
  let scale = 8; // pixels per metre
  let w = 1;
  let h = 1;
  const X = (p: Pt) => (p[0] - cx) * scale + w / 2;
  const Y = (p: Pt) => h / 2 - (p[1] - cy) * scale;
  const world = (e: { clientX: number; clientY: number }): Pt => {
    const b = svg.getBoundingClientRect();
    return [(e.clientX - b.left - w / 2) / scale + cx, (h / 2 - (e.clientY - b.top)) / scale + cy];
  };
  const pts = (r: Pt[]) => r.map((p) => `${X(p).toFixed(2)},${Y(p).toFixed(2)}`).join(' ');

  function add(parent: SVGElement, tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    parent.append(n);
    return n;
  }

  /** Context: redrawn only when the view moves or the site arrives. */
  function drawBack(): void {
    back.replaceChildren();
    placeArt();
    if (woodsAt !== (artOn() ? scale : 0)) drawWoods();
    if (map) {
      const { grid: g, url } = map;
      const o: Pt = [g.x0, g.y1];
      add(back, 'image', { href: url, x: X(o), y: Y(o), width: g.cols * g.cell * scale, height: g.rows * g.cell * scale, preserveAspectRatio: 'none', class: 'p-sun' });
    }
    for (const b of artOn() ? [] : data.site?.neighbours ?? []) {
      const d = [b.ring, ...b.holes].map((r) => `M${pts(r)}Z`).join('');
      add(back, 'path', { d, 'fill-rule': 'evenodd', class: b.onParcel ? 'p-existing' : 'p-neighbour' });
    }
    for (const r of data.land ?? []) if (r !== data.parcel) add(back, 'polygon', { points: pts(r), class: 'p-parcel bare' });
    add(back, 'polygon', { points: pts(data.parcel), class: map || artOn() ? 'p-parcel bare' : 'p-parcel' });
    for (const f of data.filets) {
      if (f.line.length < 2) continue;
      const kind = filetKindOf(f.name);
      const far = f.line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - f.line[i][0], p[1] - f.line[i][1]), 0) * scale;
      const l = kind && filetLine(kind, FILET_PX, far);
      add(back, 'polyline', { points: pts(f.line), class: 'p-filet under', 'stroke-width': (l?.width ?? 8) + 3 });
      add(back, 'polyline', { points: pts(f.line), class: 'p-filet', 'stroke-width': l?.width ?? 8, 'stroke-linecap': l?.cap ?? 'butt', ...(l?.dash ? { 'stroke-dasharray': l.dash.map((v) => +v.toFixed(2)).join(' ') } : {}) });
      if (!l) add(back, 'polyline', { points: pts(f.line), class: 'p-filet under', 'stroke-width': 4 }); // hollow: like none of the plan's lines
      const m: Pt = [(f.line[0][0] + f.line[f.line.length - 1][0]) / 2, (f.line[0][1] + f.line[f.line.length - 1][1]) / 2];
      add(back, 'text', { x: X(m), y: Y(m) + 16, class: 'p-note' }, kind ? `filet ${f.name}` : `filet ? ${f.name}`);
    }
    drawCodes();
    // Scale bar
    const m = [1, 2, 5, 10, 20, 50, 100].find((v) => v * scale > 60) ?? 100;
    add(back, 'path', { d: `M14 ${h - 18}v5h${m * scale}v-5`, class: 'p-scale' });
    add(back, 'text', { x: 14, y: h - 24, class: 'p-note start' }, `${m} m`);
    add(back, 'path', { d: `M${w - 24} 38l6 -20l6 20l-6 -4z`, class: 'p-north' });
    add(back, 'text', { x: w - 18, y: 52, class: 'p-note' }, 'N');
  }

  /** Ridge, and an arrow the way the water runs, with the angle. */
  function drawRoof(b: Block): void {
    const l = lieOf(b.outline, b.roof!);
    const { d } = l;
    const across: Pt = [-d[1], d[0]];
    const o: Pt = [l.mid * d[0], l.mid * d[1]];
    const inner = crossings(ringsOf(b), o, across);
    if (!inner.length) return;
    const on = ([t0, t1]: [number, number], s = 0): [Pt, Pt] => [t0, t1].map((t): Pt => [o[0] + t * across[0] + s * d[0], o[1] + t * across[1] + s * d[1]]) as [Pt, Pt];
    if (b.roof!.slopes === 2) for (const span of inner) { const [p, q] = on(span); add(front, 'line', { x1: X(p), y1: Y(p), x2: X(q), y2: Y(q), class: 'p-ridge' }); }
    const [t0, t1] = [...inner].sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
    const c = on([(t0 + t1) / 2, 0])[0];
    const long = Math.min(26, ((l.hi - l.lo) * scale) / 3);
    if (long < 10) return;
    for (const way of b.roof!.slopes === 2 ? [1, -1] : [1]) {
      const v: Pt = [d[0] * way, -d[1] * way];
      const [x, y] = [X(c) + v[0] * 5, Y(c) + v[1] * 5];
      const tip: Pt = [x + v[0] * long, y + v[1] * long];
      add(front, 'path', { d: `M${x} ${y}L${tip[0]} ${tip[1]}M${tip[0] - v[0] * 6 - v[1] * 4} ${tip[1] - v[1] * 6 + v[0] * 4}L${tip[0]} ${tip[1]}L${tip[0] - v[0] * 6 + v[1] * 4} ${tip[1] - v[1] * 6 - v[0] * 4}`, class: 'p-ridge' });
    }
    add(front, 'text', { x: X(c) + across[0] * 14, y: Y(c) - across[1] * 14 + 4, class: 'p-note' }, `${Math.round(l.angle)}°`);
  }

  /** The student's own trees, whatever the style: double ring, cross at the trunk. Under a volume: dashed, still there to be moved. */
  function drawPlants(): void {
    for (const t of plantsOf(model.project)) {
      const [x, y, r] = [X(t.at), Y(t.at), Math.max(5, (sizeOf(t).crown / 2) * scale)];
      const k = `p-plant${coveredBy(t.at, model.project.blocks) ? ' covered' : ''}${planter.picked === t.id ? ' on' : ''}`;
      add(front, 'circle', { cx: x, cy: y, r, class: k });
      if (r > 9) add(front, 'circle', { cx: x, cy: y, r: r - 3, class: `${k} inner` });
      add(front, 'path', { d: `M${x - 4} ${y}h8M${x} ${y - 4}v8`, class: `${k} inner` });
    }
  }

  /** The limits marked « voie » or « séparative »; while marking, every limit, over the walls that would take the click. */
  function drawLimits(marking: boolean): void {
    data.parcel.forEach((a, i) => {
      const b = data.parcel[(i + 1) % data.parcel.length];
      const kind = data.recul!.kindOf(i);
      if (!kind && !marking) return;
      const at = { x1: X(a), y1: Y(a), x2: X(b), y2: Y(b) };
      add(front, 'line', { ...at, class: `p-side${kind ? ' on' : ''}${marking ? '' : ' still'}`, ...(marking ? { 'data-side': i } : {}) });
      // Never by the colour alone. Towards one end: the lengths of the walls are written in the middle.
      const long = Math.hypot(at.x2 - at.x1, at.y2 - at.y1);
      if (!kind || long < 46) return;
      const { out } = edge(data.parcel, i);
      const t = long > 140 ? 0.2 : 0.5;
      add(front, 'text', { x: Math.min(w - 42, Math.max(42, at.x1 + (at.x2 - at.x1) * t + out[0] * 30)), y: at.y1 + (at.y2 - at.y1) * t - out[1] * 18 + 4, class: 'p-note' }, kind === 'voie' ? 'voie' : 'séparative');
    });
  }

  function drawFront(): void {
    front.replaceChildren();
    drawCut();
    const p = model.project;
    const firm = data.recul?.asks() ?? null;
    const marking = !!data.recul?.marking();
    const tests = firm ? [] : testLevels(p, data.parcel);
    const top = tests[tests.length - 1];
    if (top) for (const r of top.region) add(front, 'polygon', { points: pts(r), class: 'p-test' });
    if (firm) for (const r of leftBy(data.parcel, firm)) add(front, 'polygon', { points: pts(r), class: 'p-test firm' });
    if (!firm && !marking && p.testRule) data.parcel.forEach((a, i) => {
      const b = data.parcel[(i + 1) % data.parcel.length];
      add(front, 'line', { x1: X(a), y1: Y(a), x2: X(b), y2: Y(b), class: p.testSides.includes(i) ? 'p-side on' : 'p-side', 'data-side': i });
    });
    if (firm && !marking) drawLimits(false);
    // Lower volumes first, so the ones on top stay reachable.
    const s = model.selected;
    for (const b of [...p.blocks].sort((a, c) => a.from - c.from)) {
      const active = s ? idsOf(s).includes(b.id) : p.blocks.length === 1;
      add(front, 'path', { d: groundOf(b).map((r) => `M${pts(r)}Z`).join(''), 'fill-rule': 'evenodd', class: `p-building${active ? '' : ' dim'}${artOn() ? ' over' : ''}`, 'data-body': b.id });
      if (b.roof) drawRoof(b);
      // A free shape: its edges as seen from above. Its walls are not pushed from the plan.
      if (b.shape) {
        for (const [p, q] of ridgesOf(b)) add(front, 'line', { x1: X([p[0], p[1]]), y1: Y([p[0], p[1]]), x2: X([q[0], q[1]]), y2: Y([q[0], q[1]]), class: 'p-wall' });
        continue;
      }
      ringsOf(b).forEach((r, ring) => r.forEach((_, i) => {
        const e = edge(r, i);
        const at = { x1: X(e.a), y1: Y(e.a), x2: X(e.b), y2: Y(e.b) };
        const on = active && s?.wall === i && (s.ring ?? 0) === ring;
        if (active && s?.corner === i && (s.ring ?? 0) === ring) add(front, 'circle', { cx: X(e.a), cy: Y(e.a), r: 6, class: 'p-corner' });
        add(front, 'line', { ...at, class: on ? 'p-wall on' : 'p-wall' });
        add(front, 'line', { ...at, class: 'p-grab', 'data-block': b.id, 'data-ring': ring, 'data-wall': i });
        if (active && e.len * scale > 34) {
          const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
          add(front, 'text', { x: X(mid) + e.out[0] * 18, y: Y(mid) - e.out[1] * 13 + 4, class: 'p-dim' }, fmt(e.len));
        }
      }));
    }
    drawPlants();
    if (marking) drawLimits(true);
  }

  function fit(): void {
    const xs = data.parcel.map((p) => p[0]);
    const ys = data.parcel.map((p) => p[1]);
    cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    scale = Math.min(w / (Math.max(...xs) - Math.min(...xs) + 6), h / (Math.max(...ys) - Math.min(...ys) + 6), 60);
  }

  let fitted = false;
  const resize = new ResizeObserver(() => {
    w = host.clientWidth;
    h = host.clientHeight;
    if (!w || !h) return;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (!fitted) fit();
    fitted = true;
    drawBack();
    drawFront();
  });
  resize.observe(host);

  // --- pointer ---------------------------------------------------------------
  let move: ((e: PointerEvent) => void) | null = null;
  /** What a press is on: the attributes of the drawing, or what is nearest to a finger. */
  type Grip = { cut?: string; side?: string; block?: string; ring?: string; wall?: string; body?: string; plant?: string };
  let owner: number | null = null;
  let letGo: (() => void) | null = null;
  /** « Planter »: where a press on free ground began. If it lifts without having moved, a tree is planted there, or let go with the other tools. */
  let seed: Pt | null = null;

  /** Why a pull goes no further. */
  const why = document.createElement('p');
  why.className = 'vw-planwhy';
  why.setAttribute('role', 'status');
  why.hidden = true;
  host.append(why);
  function say(text: string | null): void {
    why.hidden = !text;
    if (text && why.textContent !== text) why.textContent = text;
  }

  function begin(e: PointerEvent, t: Grip): void {
    const from = world(e);
    const start = model.project.blocks;
    const mine = ownChange(start);
    /** Only what this drag moves; what changed elsewhere meanwhile stays. */
    const live = (next: Block[]) => {
      if (model.drag({ blocks: mine(model.project.blocks, next).blocks })) return say(null);
      mine.refused();
      say(model.why());
    };
    const on = t.wall ? t.block : t.body;
    say(null);
    if (t.plant) {
      const held = planter.grab(Number(t.plant), isTouch(e));
      if (!held) return say('Cet arbre est déjà tenu.');
      owner = e.pointerId;
      letGo = held.end;
      const [x0, y0] = [e.clientX, e.clientY];
      let going = false;
      move = (m) => {
        // The hand trembles before a click.
        if (!going && Math.hypot(m.clientX - x0, m.clientY - y0) < slop(m)) return;
        going = true;
        const q = world(m);
        say(held.to([held.from[0] + q[0] - from[0], held.from[1] + q[1] - from[1]]));
      };
      return;
    }
    if (on && model.isHeld(Number(on))) return say('Ce volume est déjà tenu.');
    const adds = !t.cut && (e.shiftKey || !!data.many?.());
    if (adds && t.wall) t = { body: t.block };
    owner = e.pointerId;
    if (on) letGo = model.hold(Number(on), isTouch(e));
    if (t.cut && cut) {
      const { a, b } = cut.line;
      const held = t.cut;
      move = (m) => {
        const q = world(m);
        const d: Pt = [q[0] - from[0], q[1] - from[1]];
        const by = (p: Pt): Pt => [p[0] + d[0], p[1] + d[1]];
        const line = held === 'line' ? { a: by(a), b: by(b) } : pullEnd({ a, b }, held as 'a' | 'b', by(held === 'a' ? a : b), data.land ?? [data.parcel], m.altKey).cut;
        if (!allowedCut(line)) return;
        cut!.line = line;
        drawCut();
        cut!.moved(line);
      };
    } else if (t.side) {
      const i = Number(t.side);
      if (data.recul?.marking()) return data.recul.tap(i);
      const s = model.project.testSides;
      model.edit({ testSides: s.includes(i) ? s.filter((k) => k !== i) : [...s, i] });
    } else if (t.wall) {
      const [block, ring, wall] = [t.block, t.ring, t.wall].map(Number);
      const { out } = edge(ringsOf(byId(start, block)!)[ring], wall);
      model.select({ block, ring, wall });
      move = (m) => {
        const q = world(m);
        const d = (q[0] - from[0]) * out[0] + (q[1] - from[1]) * out[1];
        const next = pushWall(start, block, ring, wall, Math.round(d * 20) / 20);
        if (next) live(next);
        else say('Impossible : la forme se croiserait, ou un mur ferait moins de 0,50 m.');
      };
    } else if (t.body) {
      const block = Number(t.body);
      const s = model.selected;
      // Maj + click adds a volume, or takes it out; one of several picked moves them all.
      const many = s && s.wall === undefined && s.corner === undefined ? idsOf(s) : [];
      if (adds) {
        togglePick(model, block);
        return stop();
      }
      if (!many.includes(block)) model.select({ block });
      const ids = idsOf(model.selected);
      move = (m) => {
        const q = world(m);
        live(moveBy(start, ids, q[0] - from[0], q[1] - from[1]));
      };
    } else {
      const c = [cx, cy];
      const [x0, y0] = [e.clientX, e.clientY];
      if (isTouch(e) || e.button === 0) seed = [x0, y0];
      move = (m) => {
        cx = c[0] - (m.clientX - x0) / scale;
        cy = c[1] + (m.clientY - y0) / scale;
        drawBack();
        drawFront();
      };
    }
  }
  /** The press that lifts here was a tap on free ground. */
  function sow(e: PointerEvent): void {
    if (!seed || Math.hypot(e.clientX - seed[0], e.clientY - seed[1]) >= slop(e)) return;
    if (planter.on) say(planter.plant(world(e)));
    else planter.pick(null);
  }
  const stop = () => {
    move = null;
    seed = null;
    owner = null;
    letGo?.();
    letGo = null;
    model.endDrag();
  };

  // Fingers: one pulls or slides the plan, two together move and zoom it. A second one never takes the place of the first.
  const fingers = new Map<number, Pt | null>();
  let tap: { at: Pt; grip: Grip } | null = null;
  let pinch: { ids: [number, number]; ground: Pt; apart: number; scale: number } | null = null;
  const REACH = 22;
  /** « Planter » is on: only planted trees can be taken; the rest is ground. */
  function plantAt(e: PointerEvent, reach: number): Grip {
    const id = planter.at(world(e), reach / scale);
    return id === null ? {} : { plant: String(id) };
  }
  /** With the other tools: a planted tree can be taken too, unless volumes are being picked or limits marked. */
  function treeOr(e: PointerEvent, own: Grip): Grip {
    if (own.cut || e.shiftKey || data.many?.() || data.recul?.marking()) return own;
    const t = plantAt(e, isTouch(e) && !own.body && !own.wall ? REACH : 10);
    return t.plant ? t : own;
  }
  /** What is under a finger, 22 px around: a line is thinner than a fingertip. */
  function gripAt(e: PointerEvent): Grip {
    const own = (e.target as SVGElement).dataset as Grip;
    if (planter.on) return plantAt(e, REACH);
    if (treeOr(e, own).plant) return treeOr(e, own);
    if (own.cut || own.side) return own;
    const p = world(e);
    /** Pixels from the finger to a line. */
    const far = (a: Pt, b: Pt) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy) * scale;
    };
    if (cut) {
      const { a, b } = cut.line;
      const [da, db] = [a, b].map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) * scale);
      if (Math.min(da, db) < REACH + 4) return { cut: da < db ? 'a' : 'b' };
      if (far(a, b) < REACH) return { cut: 'line' };
    }
    let best: Grip | null = null;
    let d = REACH;
    for (const b of model.project.blocks) {
      const inside = own.body === String(b.id) || own.block === String(b.id);
      const [xs, ys] = [0, 1].map((k) => b.outline.map((q) => q[k]));
      // Inside, walls leave at least half of the volume to be moved by.
      const deep = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * scale / 4;
      ringsOf(b).forEach((r, ring) => r.forEach((_, i) => {
        const w = edge(r, i);
        const k = far(w.a, w.b);
        if (k < d && (!inside || k < deep)) { d = k; best = { block: String(b.id), ring: String(ring), wall: String(i) }; }
      }));
    }
    if (best) return best;
    if (model.project.testRule) {
      const i = data.parcel.findIndex((a, k) => far(a, data.parcel[(k + 1) % data.parcel.length]) < REACH);
      if (i >= 0 && !own.body) return { side: String(i) };
    }
    return own.wall ? { body: own.block } : own;
  }
  function startPinch(): void {
    const [[i, a], [j, b]] = [...fingers] as [number, Pt | null][];
    if (!a || !b) return;
    pinch = { ids: [i, j], ground: world({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }), apart: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), scale };
  }
  function movePinch(): void {
    const [a, b] = pinch!.ids.map((i) => fingers.get(i));
    if (!a || !b) return;
    scale = Math.min(80, Math.max(1, (pinch!.scale * Math.hypot(a[0] - b[0], a[1] - b[1])) / pinch!.apart));
    const now = world({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
    cx += pinch!.ground[0] - now[0];
    cy += pinch!.ground[1] - now[1];
    drawBack();
    drawFront();
  }
  /** Decided when the finger lifts: a second one may come for the view. */
  const waitsForTap = (g: Grip) => !!g.side || (!g.cut && !!(g.body ?? g.wall) && !!data.many?.());
  function touchDown(e: PointerEvent): void {
    // A palm that rests is not a finger: whoever draws beside it is alone.
    for (const id of [...fingers.keys()]) {
      if (!rests(id) || (owner === id && !tap && !panning)) continue; // a volume being pulled is held, even by a finger that waits
      fingers.delete(id);
      if (pinch?.ids.includes(id)) pinch = null;
      if (owner === id) stop();
    }
    if (!fingers.size) { tap = null; panning = false; }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 2) return;
    if (fingers.size === 1) {
      tap = { at: [e.clientX, e.clientY], grip: gripAt(e) };
      // A limit of the parcel is ticked by a tap, once it is sure to be one.
      if (!waitsForTap(tap.grip)) begin(e, tap.grip);
      return;
    }
    // Something already being pulled goes on alone.
    if (owner !== null && !tap && !panning) return;
    tap = null;
    stop();
    startPinch();
  }
  let panning = false;
  function touchMove(e: PointerEvent): void {
    const from = fingers.get(e.pointerId);
    if (!from) return;
    if (leapt(from, path(e))) {
      // Two contacts taken for one another: this one is not believed again until it lifts.
      fingers.set(e.pointerId, null);
      if (pinch?.ids.includes(e.pointerId)) pinch = null;
      if (owner === e.pointerId) stop();
      tap = null;
      return;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) return movePinch();
    if (tap && Math.hypot(e.clientX - tap.at[0], e.clientY - tap.at[1]) >= slop(e)) {
      const { cut: c, side, wall, body, plant } = tap.grip;
      panning = !(c || side || wall || body || plant);
      tap = null;
      onHover(null, 0, 0);
    }
    if (!tap && owner === e.pointerId) move?.(e);
  }
  function touchUp(e: PointerEvent, lost = false): void {
    fingers.delete(e.pointerId);
    if (pinch?.ids.includes(e.pointerId)) pinch = null;
    if (tap && !lost && !fingers.size) {
      if (waitsForTap(tap.grip)) begin(e, tap.grip);
      // Reads what a mouse reads by passing over it.
      const b = svg.getBoundingClientRect();
      onHover(world(e), e.clientX - b.left, e.clientY - b.top);
    }
    if (owner === e.pointerId) {
      if (!lost && !fingers.size) sow(e);
      stop();
    }
    if (!fingers.size) { tap = null; panning = false; }
  }

  svg.addEventListener('pointerdown', (e) => {
    if (!isTouch(e) && owner !== null) return;
    svg.setPointerCapture(e.pointerId);
    if (isTouch(e)) touchDown(e);
    else begin(e, planter.on ? plantAt(e, 10) : treeOr(e, (e.target as SVGElement).dataset as Grip));
  });
  svg.addEventListener('pointermove', (e) => {
    if (isTouch(e)) return touchMove(e);
    if (owner !== null && owner !== e.pointerId) return;
    if (move) return move(e);
    svg.classList.toggle('overplant', !planter.on && !!treeOr(e, (e.target as SVGElement).dataset as Grip).plant);
    const b = svg.getBoundingClientRect();
    onHover(world(e), e.clientX - b.left, e.clientY - b.top);
  });
  // A finger that lifts leaves too: what it read stays until the next touch.
  svg.addEventListener('pointerleave', (e) => { if (!isTouch(e)) onHover(null, 0, 0); });
  svg.addEventListener('pointerup', (e) => { if (isTouch(e)) touchUp(e); else if (owner === null || owner === e.pointerId) { sow(e); stop(); } });
  svg.addEventListener('pointercancel', (e) => { if (isTouch(e)) touchUp(e, true); else stop(); });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const at = world(e);
    const k = Math.min(80, Math.max(1, scale * Math.exp(-e.deltaY * 0.0012))) / scale;
    scale *= k;
    cx = at[0] - (at[0] - cx) / k;
    cy = at[1] - (at[1] - cy) / k;
    drawBack();
    drawFront();
  }, { passive: false });

  const unplant = planter.subscribe(() => {
    svg.classList.toggle('planting', planter.on);
    if (!planter.on) say(null);
    drawFront();
  });

  return {
    update() { drawArt(); drawFront(); },
    /** Ground point under a pixel of the page. */
    at: (clientX: number, clientY: number): Pt => world({ clientX, clientY }),
    setCut(next: typeof cut) {
      cut = next;
      drawCut();
    },
    /** The tree under a pixel of the page: within its crown, or 8 px of its trunk; the nearest trunk wins. */
    treeAt(clientX: number, clientY: number): Tree | null {
      if (!artOn()) return null;
      const p = world({ clientX, clientY });
      let [best, far]: [Tree | null, number] = [null, Infinity];
      for (const t of look!.trees) {
        const d = Math.hypot(t.at[0] - p[0], t.at[1] - p[1]);
        if (d < far && d <= Math.max(8 / scale, t.crown && t.crown.radius * scale >= 7 ? t.crown.radius : 0)) [best, far] = [t, d];
      }
      return best;
    },
    /** Shows a square of at least this many metres around the parcel. */
    widen(metres: number) {
      const s = Math.min(w, h) / metres;
      if (s >= scale) return;
      fit();
      scale = s;
      drawBack();
      drawFront();
    },
    /** Plan masse look; null for the plain plan. */
    setArt(next: PlanArt | null) {
      look = next;
      still = next && siteLayers(next.solids, next.decor, next.trees, soil(), next.sun, pen, true, { dot: 0, winter: next.winter });
      woodsAt = -1;
      brought = next && modelLayers(next.models, next.solids, soil(), next.sun, pen);
      drawArt();
      drawBack();
      drawFront();
    },
    refresh() { drawBack(); drawFront(); },
    setSunMap(m: { grid: SunGrid; url: string } | null) {
      const img = map && m && back.querySelector('.p-sun');
      map = m;
      if (img) img.setAttribute('href', m!.url);
      else {
        drawArt();
        drawBack();
        drawFront();
      }
    },
    /** Outline as drawn, back in metres (used to check both views agree). */
    outline: (): Pt[] => (front.querySelector('.p-building')?.getAttribute('d') ?? '').slice(1).split('Z')[0].split(' ').map((s) => {
      const [x, y] = s.split(',').map(Number);
      return [(x - w / 2) / scale + cx, (h / 2 - y) / scale + cy];
    }),
    dispose() { unplant(); resize.disconnect(); svg.remove(); why.remove(); },
  };
}
