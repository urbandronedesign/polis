/** 2D plan (SVG, metres, north up). Reads the model; edits go back through it. */

import { byId, pushWall, ringsOf, shift } from './blocks';
import { edge } from './shape';
import { testLevels, type Model } from './model';
import type { Pt } from './frame';
import type { Site3D } from './site3d';
import type { SunGrid } from './sunhours';
import { modelLayers, projectLayers, type DrawnModel, shadeGroup, siteLayers } from './drawings';
import type { Decor, Tree } from './maquette';
import type { Solid } from './shade';
import { axes, type Cut } from './section';

/** What the plan masse needs besides the project. */
export interface PlanArt { solids: Solid[]; decor: Decor; trees: Tree[]; sun: [number, number, number]; models: DrawnModel[] }

export interface PlanData {
  parcel: Pt[];
  site: Site3D | null;
  filets: { line: Pt[]; name: string }[];
}

const NS = 'http://www.w3.org/2000/svg';
const fmt = (n: number) => n.toFixed(2).replace('.', ',');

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
  svg.append(art, back, front, over);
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

  let map: { grid: SunGrid; url: string } | null = null;
  let look: PlanArt | null = null;
  let still: ReturnType<typeof siteLayers> | null = null;
  let brought: ReturnType<typeof modelLayers> | null = null;
  /** The sun map needs the plain plan: two readings of the ground would mix. */
  const artOn = () => !!look && !map;
  const pen = (mm: number) => String(+(mm * 3.2).toFixed(2));
  function drawArt(): void {
    if (!artOn() || !still || !brought) return art.replaceChildren();
    const p = projectLayers(model.project, look!.solids, data.site?.ground ?? null, look!.sun, pen);
    art.innerHTML = still.base + shadeGroup(still.ground + p.ground + brought.ground) + still.roofs + shadeGroup(still.roofShade + p.roofShade + brought.roofShade) + brought.body + p.body + still.trees;
  }
  const placeArt = () => art.setAttribute('transform', `matrix(${scale} 0 0 ${-scale} ${X([0, 0])} ${Y([0, 0])})`);
  let cx = 0;
  let cy = 0;
  let scale = 8; // pixels per metre
  let w = 1;
  let h = 1;
  const X = (p: Pt) => (p[0] - cx) * scale + w / 2;
  const Y = (p: Pt) => h / 2 - (p[1] - cy) * scale;
  const world = (e: PointerEvent | WheelEvent): Pt => {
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
    if (map) {
      const { grid: g, url } = map;
      const o: Pt = [g.x0, g.y1];
      add(back, 'image', { href: url, x: X(o), y: Y(o), width: g.cols * g.cell * scale, height: g.rows * g.cell * scale, preserveAspectRatio: 'none', class: 'p-sun' });
    }
    for (const b of artOn() ? [] : data.site?.neighbours ?? []) {
      const d = [b.ring, ...b.holes].map((r) => `M${pts(r)}Z`).join('');
      add(back, 'path', { d, 'fill-rule': 'evenodd', class: b.onParcel ? 'p-existing' : 'p-neighbour' });
    }
    add(back, 'polygon', { points: pts(data.parcel), class: map || artOn() ? 'p-parcel bare' : 'p-parcel' });
    for (const f of data.filets) {
      if (f.line.length < 2) continue;
      add(back, 'polyline', { points: pts(f.line), class: 'p-filet' });
      const m: Pt = [(f.line[0][0] + f.line[f.line.length - 1][0]) / 2, (f.line[0][1] + f.line[f.line.length - 1][1]) / 2];
      add(back, 'text', { x: X(m), y: Y(m) + 16, class: 'p-note' }, `filet ${f.name}`);
    }
    // Scale bar
    const m = [1, 2, 5, 10, 20, 50, 100].find((v) => v * scale > 60) ?? 100;
    add(back, 'path', { d: `M14 ${h - 18}v5h${m * scale}v-5`, class: 'p-scale' });
    add(back, 'text', { x: 14, y: h - 24, class: 'p-note start' }, `${m} m`);
    add(back, 'path', { d: `M${w - 24} 38l6 -20l6 20l-6 -4z`, class: 'p-north' });
    add(back, 'text', { x: w - 18, y: 52, class: 'p-note' }, 'N');
  }

  function drawFront(): void {
    front.replaceChildren();
    drawCut();
    const p = model.project;
    const tests = testLevels(p, data.parcel);
    const top = tests[tests.length - 1];
    if (top) for (const r of top.region) add(front, 'polygon', { points: pts(r), class: 'p-test' });
    data.parcel.forEach((a, i) => {
      const b = data.parcel[(i + 1) % data.parcel.length];
      const on = p.testSides.includes(i);
      if (p.testRule) add(front, 'line', { x1: X(a), y1: Y(a), x2: X(b), y2: Y(b), class: on ? 'p-side on' : 'p-side', 'data-side': i });
    });
    // Lower volumes first, so the ones on top stay reachable.
    const s = model.selected;
    for (const b of [...p.blocks].sort((a, c) => a.from - c.from)) {
      const active = s ? s.block === b.id : p.blocks.length === 1;
      add(front, 'path', { d: ringsOf(b).map((r) => `M${pts(r)}Z`).join(''), 'fill-rule': 'evenodd', class: `p-building${active ? '' : ' dim'}${artOn() ? ' over' : ''}`, 'data-body': b.id });
      ringsOf(b).forEach((r, ring) => r.forEach((_, i) => {
        const e = edge(r, i);
        const at = { x1: X(e.a), y1: Y(e.a), x2: X(e.b), y2: Y(e.b) };
        const on = active && s?.wall === i && (s.ring ?? 0) === ring;
        add(front, 'line', { ...at, class: on ? 'p-wall on' : 'p-wall' });
        add(front, 'line', { ...at, class: 'p-grab', 'data-block': b.id, 'data-ring': ring, 'data-wall': i });
        if (active && e.len * scale > 34) {
          const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
          add(front, 'text', { x: X(mid) + e.out[0] * 18, y: Y(mid) - e.out[1] * 13 + 4, class: 'p-dim' }, fmt(e.len));
        }
      }));
    }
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
  svg.addEventListener('pointerdown', (e) => {
    const t = e.target as SVGElement;
    const from = world(e);
    const start = model.project.blocks;
    svg.setPointerCapture(e.pointerId);
    if (t.dataset.cut && cut) {
      const { a, b } = cut.line;
      const held = t.dataset.cut;
      move = (m) => {
        const q = world(m);
        const d: Pt = [q[0] - from[0], q[1] - from[1]];
        const by = (p: Pt): Pt => [p[0] + d[0], p[1] + d[1]];
        const line = { a: held === 'b' ? a : by(a), b: held === 'a' ? b : by(b) };
        if (Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) < 5) return;
        cut!.line = line;
        drawCut();
        cut!.moved(line);
      };
    } else if (t.dataset.side) {
      const i = Number(t.dataset.side);
      const s = model.project.testSides;
      model.edit({ testSides: s.includes(i) ? s.filter((k) => k !== i) : [...s, i] });
    } else if (t.dataset.wall) {
      const [block, ring, wall] = [t.dataset.block, t.dataset.ring, t.dataset.wall].map(Number);
      const { out } = edge(ringsOf(byId(start, block)!)[ring], wall);
      model.select({ block, ring, wall });
      move = (m) => {
        const q = world(m);
        const d = (q[0] - from[0]) * out[0] + (q[1] - from[1]) * out[1];
        const next = pushWall(start, block, ring, wall, Math.round(d * 20) / 20);
        if (next) model.drag({ blocks: next });
      };
    } else if (t.dataset.body) {
      const block = Number(t.dataset.body);
      model.select({ block });
      move = (m) => {
        const q = world(m);
        model.drag({ blocks: shift(start, block, q[0] - from[0], q[1] - from[1]) });
      };
    } else {
      const c = [cx, cy];
      const [x0, y0] = [e.clientX, e.clientY];
      move = (m) => {
        cx = c[0] - (m.clientX - x0) / scale;
        cy = c[1] + (m.clientY - y0) / scale;
        drawBack();
        drawFront();
      };
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (move) return move(e);
    const b = svg.getBoundingClientRect();
    onHover(world(e), e.clientX - b.left, e.clientY - b.top);
  });
  svg.addEventListener('pointerleave', () => onHover(null, 0, 0));
  const stop = () => {
    move = null;
    model.endDrag();
  };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);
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

  return {
    update() { drawArt(); drawFront(); },
    /** Ground point under a pixel of the page. */
    at: (clientX: number, clientY: number): Pt => world({ clientX, clientY } as PointerEvent),
    setCut(next: typeof cut) {
      cut = next;
      drawCut();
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
      still = next && siteLayers(next.solids, next.decor, next.trees, data.site?.ground ?? null, next.sun, pen, true);
      brought = next && modelLayers(next.models, next.solids, data.site?.ground ?? null, next.sun, pen);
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
    dispose() { resize.disconnect(); svg.remove(); },
  };
}
