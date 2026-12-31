import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { areaOf, refusal, type Block } from '../blocks';
import { createModel, type Project } from '../model';
import type { Stage3D } from '../scene3d';
import { pieceOf, shapeOf, standsOn } from '../shaped';
import { bisect, separate } from './refine';
import type { createForm as Create } from './session';
import { edgeKey, normalOf, solidOf, type P3 } from './solid';

/** As much of a page as the mode asks for: it draws nothing, and keeps nothing. */
class Fake {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  hidden = false;
  title = ''; className = ''; textContent = ''; innerHTML = '';
  offsetWidth = 50; offsetHeight = 20; clientWidth = 1000; clientHeight = 700;
  setAttribute() {} append() {} remove() {} removeEventListener() {} setPointerCapture() {} hasPointerCapture() { return true; } focus() {}
  heard: Record<string, (e: unknown) => void> = {};
  addEventListener(what: string, f: (e: unknown) => void) { this.heard[what] = f; }
  classList = { toggle() {} };
  hasAttribute() { return false; }
  closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 700 }; }
}
let createForm: typeof Create;
const made: Fake[] = [];
beforeAll(async () => {
  const make = () => { const el = new Fake(); made.push(el); return el; };
  vi.stubGlobal('document', { createElement: make, createElementNS: make, activeElement: null, documentElement: new Fake(), body: new Fake(), addEventListener() {} });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  ({ createForm } = await import('./session'));
});
/** Closed at the end: a repaint still to come would find no page. */
const opened: { dispose(): void }[] = [];
afterAll(() => { opened.forEach((f) => f.dispose()); vi.unstubAllGlobals(); });

const box = (more: Partial<Block> = {}): Block => ({ id: 1, outline: [[0, 0], [18, 0], [18, 12], [0, 12]], holes: [], from: 0, levels: 3, floorH: 3, ...more });
const on = (from: number): Block => ({ id: 2, outline: [[2, 2], [8, 2], [8, 8], [2, 8]], holes: [], from, levels: 1, floorH: 3 });
function open(...blocks: Block[]) {
  const camera = new THREE.PerspectiveCamera(45, 1000 / 700, 0.5, 3000);
  camera.position.set(30, 30, -30);
  camera.lookAt(9, 4.5, -6);
  camera.updateMatrixWorld(true);
  const canvas = new Fake();
  const model = createModel({ blocks, baseZ: 0, testRule: false, testSides: [] } as unknown as Project);
  model.select({ block: 1 });
  let said = '';
  const form = createForm({
    stage: { canvas, camera, orbit: { enabled: true }, datum: () => 0, host: new Fake(), onDraw: () => () => {} } as unknown as Stage3D,
    model, parcel: [[-50, -50], [80, -50], [80, 80], [-50, 80]], neighbours: () => [], show() {}, before: () => [], rest() {}, say: (t) => { said = t; }, changed() {},
  });
  opened.push(form);
  form.enter();
  const press = (keys: string) => { for (const k of keys.split(' ')) form.key({ key: k, code: /^\d$/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, target: canvas, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false } as unknown as KeyboardEvent); };
  const pick = (kind: 'vertex' | 'edge' | 'face', want: string) => { form.setKind(kind); for (let i = 0; i < 200; i++) { press('n'); if (form.state().picked[0] === want) return; } throw new Error(`no ${kind} ${want}`); };
  const top = () => { const { v, f } = form.state().solid!; return String(f.reduce((m, r, i) => (normalOf(v, r[0])[2] > 0.99 && (m < 0 || v[r[0][0]][2] > v[f[m][0][0]][2]) ? i : m), -1)); };
  const at = (p: P3) => form.state().solid!.v.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-3);
  let steps = 0;
  return { form, model, press, pick, top, at, said: () => said, block: (id = 1) => model.project.blocks.find((b) => b.id === id)!, undone: () => { for (steps = 0; model.canUndo(); steps++) model.undo(); return steps; } };
}

describe('two people on one handle', () => {
  it('the second finger neither stops nor ends the pull of the first', () => {
    const t = open(box());
    t.pick('face', t.top());
    const grip = made.filter((el) => el.className === 'gz-h fm-h').at(-1)!;
    const send = (what: string, pointerId: number, x: number, y: number) => grip.heard[what]({ pointerId, clientX: x, clientY: y, button: 0, buttons: 1, pointerType: 'touch', preventDefault() {}, stopPropagation() {} });
    const high = () => Math.max(...t.form.state().solid!.v.map((p) => p[2]));
    send('pointerdown', 1, 500, 300);
    send('pointermove', 1, 500, 200);
    const pulled = t.form.state().solid!.v;
    expect(pulled).not.toEqual(t.block().shape?.v);
    for (const what of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) send(what, 2, 510, 310);
    expect([t.form.state().moving, t.form.state().solid!.v]).toEqual([true, pulled]);
    send('pointerup', 1, 500, 200);
    expect([t.form.state().moving, high() > 0, t.undone()]).toEqual([false, true, 1]);
  });
});

describe('what stands on the roof', () => {
  it('goes with a level roof, by keys, from the panel, and with « Dernière action »', () => {
    const t = open(box(), on(9));
    t.pick('face', t.top());
    t.press('e 3 Enter');
    expect([t.block().levels, t.block(2).from]).toEqual([4, 12]);
    expect(t.form.again(6)).toBeNull();
    expect([t.block().levels, t.block(2).from, t.undone()]).toEqual([5, 15, 1]);
    t.form.enter();
    t.pick('face', t.top());
    expect(t.form.exact('z', 1.5)).toBeNull();
    expect([t.block().levels, t.block(2).from]).toEqual([3, 10.5]);
  });
  it('says so when it can no longer stand there', () => {
    const t = open(box(), on(9));
    t.pick('edge', edgeKey(t.at([0, 0, 9]), t.at([18, 0, 9])));
    t.press('g z 1 Enter');
    expect(t.block(2).from).toBe(9);
    expect(t.said()).toMatch(/ne touche plus le toit/);
  });
});

describe('storeys', () => {
  it('pushed down never adds one, and a last one too low to stand in goes', () => {
    const t = open(box());
    t.pick('face', t.top());
    t.press('g z 6 Enter e - 1 Enter');
    expect(t.block().levels).toBe(3);
    const low = open(box());
    low.pick('face', low.top());
    low.press('e - 2 , 9 Enter');
    expect(low.block().levels).toBe(2);
    expect(low.form.again(-1)).toBeNull();
    expect(low.block().levels).toBe(3);
  });
  it('none more is offered under a pitched roof', () => {
    const t = open(box({ roof: { slopes: 2, way: 90, by: 'angle', value: 30 } }));
    const { v } = t.form.state().solid!;
    const high = Math.max(...v.map((p) => p[2]));
    const ridge = v.flatMap((p, i) => (high - p[2] < 1e-6 ? [i] : []));
    t.pick('edge', edgeKey(ridge[0], ridge[1]));
    t.press('g z 0 , 1 Enter');
    expect([t.block().shape !== undefined, t.form.state().room]).toEqual([true, false]);
    const flat = open(box());
    flat.pick('face', flat.top());
    flat.press('g z 3 Enter');
    expect(flat.form.state().room).toBe(true);
  });
});

describe('keys', () => {
  it('X typed after a tool that was refused takes nothing away', () => {
    const t = open(box());
    t.pick('vertex', String(t.at([18, 12, 9])));
    t.press('r x 4 5');
    expect(t.model.canUndo()).toBe(false);
    t.form.enter();
    t.pick('edge', edgeKey(t.at([0, 0, 9]), t.at([18, 0, 9])));
    t.press('e x');
    expect(t.model.canUndo()).toBe(false);
    t.press('x');
    expect(t.model.canUndo()).toBe(true);
  });
  it('the arrows come back when the tool has nothing to do with what is picked', () => {
    const t = open(box());
    t.pick('face', t.top());
    t.press('e 3 Enter 1');
    expect(t.form.state().op).toBe('move');
  });
});

describe('« Dernière action »', () => {
  it('is there after a value typed in the panel, as after a gesture', () => {
    const t = open(box());
    t.pick('face', t.top());
    expect(t.form.exact('z', 2)).toBeNull();
    expect(t.form.state().last).toMatchObject({ unit: 'm', value: 2 });
    expect(t.form.again(1)).toBeNull();
    expect(Math.max(...t.form.state().solid!.v.map((p) => p[2]))).toBeCloseTo(10, 6);
    expect(t.form.reach(2, 11)).toBeNull();
    expect(t.form.again(12)).toBeNull();
    expect(Math.max(...t.form.state().solid!.v.map((p) => p[2]))).toBeCloseTo(12, 6);
    expect(t.undone()).toBe(2);
  });
  it('refuses what the panel refuses, and what changes nothing', () => {
    const t = open(box());
    t.pick('face', t.top());
    t.press('i 1 Enter');
    for (const v of [0, -1]) expect(t.form.again(v)).toMatch(/plus grande que 0/);
    t.press('e - 1 Enter');
    expect(t.form.again(0)).toMatch(/ne change rien/);
    expect(t.form.state().last?.value).toBe(-1);
    expect(t.undone()).toBe(2);
  });
  it('waits while a finger holds a volume', () => {
    const t = open(box(), on(20));
    t.pick('face', t.top());
    t.press('e 3 Enter');
    const drop = t.model.hold(2, true);
    expect(t.form.again(6)).toMatch(/tenu/);
    drop();
    expect(t.undone()).toBe(1);
  });
});

const ok = <T>(x: T | string): T => { if (typeof x === 'string') throw new Error(x); return x; };
const ringAt = (s: Parameters<typeof bisect>[0], z: number) => { const c = ok(bisect(s, [0, 0, z], [0, 0, 1])); return [c.solid, 'edge', c.keys] as const; };

describe('refining, by keys and buttons', () => {
  it('slides with G G, the other way with « − », and again with another value', () => {
    const t = open(box());
    t.pick('edge', edgeKey(t.at([0, 0, 9]), t.at([18, 0, 9])));
    t.press('g g 2 Enter');
    expect(t.block().shape!.v.filter((p) => p[1] === 2 || Math.abs(p[2] - 7) < 1e-6)).toHaveLength(2);
    expect(t.form.again(3)).toBeNull();
    expect(t.form.again(0)).toMatch(/plus grande que 0/);
    expect(t.undone()).toBe(1);
    t.form.enter();
    t.pick('edge', edgeKey(t.at([0, 0, 9]), t.at([18, 0, 9])));
    t.press('g g 2 - Enter');
    expect(t.form.state().last?.value).toBe(2);
    t.press('3');
    expect(t.form.state().op).toBe('move');
  });
  it('bevels several edges, and changes the number of facets after', () => {
    const t = open(box());
    t.pick('face', t.top());
    t.press('2');
    expect(t.form.state().picked).toHaveLength(4);
    t.form.begin('bevel');
    t.press('1 ArrowUp ArrowUp Enter');
    expect([t.form.state().last?.cuts, t.block().shape!.f.length]).toEqual([3, 18]);
    expect(t.form.setCuts(2)).toBeNull();
    expect(t.block().shape!.f.length).toBe(14);
    expect(t.form.again(0.5)).toBeNull();
    expect([t.block().shape!.f.length, t.undone()]).toEqual([14, 1]);
    // with something else picked, the number is for the next one
    t.form.enter();
    t.pick('edge', edgeKey(t.at([0, 0, 0]), t.at([0, 0, 9])));
    t.form.setCuts(3);
    t.form.begin('bevel');
    t.press('1 Enter');
    const made = t.block().shape!.f.length;
    t.pick('edge', edgeKey(t.at([18, 12, 0]), t.at([18, 12, 9])));
    expect(t.form.setCuts(4)).toBeNull();
    expect([t.block().shape!.f.length, t.form.state().cuts, t.form.state().picked.length]).toEqual([made, 4, 1]);
  });
  it('separates along a level cut: two volumes, what stood on the roof still stands', () => {
    const t = open(box(), on(9));
    t.pick('edge', edgeKey(t.at([0, 0, 0]), t.at([0, 0, 9])));
    t.press('p');
    expect(t.said()).toMatch(/ne font pas le tour/);
    // cut level at 6 m by a plane through three corners made there
    for (const p of [[0, 0], [18, 0], [18, 12]] as const) { t.pick('edge', edgeKey(t.at([...p, 0]), t.at([...p, 9]))); t.form.point(); expect(t.form.again(6)).toBeNull(); }
    // all three, by « Même hauteur »
    t.pick('vertex', String(t.at([0, 0, 6])));
    t.form.level();
    expect(t.form.state().picked).toHaveLength(3);
    t.form.setCutting('plane');
    expect(t.said()).toMatch(/trois sommets/);
    t.press('p');
    expect(t.said()).toMatch(/^2 volumes/);
    expect(t.model.project.blocks.map((b) => [b.id, b.from, b.levels])).toEqual([[1, 0, 2], [2, 9, 1], [3, 6, 1]]);
    expect(t.said()).not.toMatch(/ne touche plus/);
    t.press('Escape');
    t.model.undo();
    expect(t.model.project.blocks).toHaveLength(2);
  });
  it('makes simple volumes of a turned building, and refuses a sliver in words', () => {
    for (let a = 1; a < 90; a += 8) {
      const [c, d] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      const b = box({ outline: [[0, 0], [18, 0], [18, 12], [0, 12]].map(([x, y]) => [Math.round((x * c - y * d) * 1000) / 1000, Math.round((x * d + y * c) * 1000) / 1000] as [number, number]) });
      const cut = ok(bisect(solidOf(b), [9 * c, 9 * d, 0], [c, d, 0]));
      expect(ok(separate(cut.solid, 'edge', cut.keys)).map((p) => pieceOf(b, p, 1)!.shape)).toEqual([undefined, undefined]);
    }
    const thin = ok(bisect(solidOf(box()), [0.02, 0, 0], [1, 0, 0]));
    expect(ok(separate(thin.solid, 'edge', thin.keys)).map((p) => pieceOf(box(), p, 1) === null)).toEqual([false, true]);
  });
  it('gives each piece its storeys, its foot and its outline', () => {
    const t = open(box({ ground: true }), on(9));
    const b = t.block();
    const s = solidOf(b);
    const cut = bisect(s, [0, 0, 6], [0, 0, 1]);
    if (typeof cut === 'string') throw new Error(cut);
    const parts = separate(cut.solid, 'edge', cut.keys);
    if (typeof parts === 'string') throw new Error(parts);
    const [low, high] = [pieceOf(b, parts[0], 1)!, pieceOf(b, parts[1], 3)!];
    expect([low.from, low.levels, low.ground, high.from, high.levels, high.ground]).toEqual([0, 2, true, 6, 1, undefined]);
    expect([low, high].map((x) => Math.round(areaOf(x)))).toEqual([216, 216]);
    // whole storeys, upright walls: simple volumes again
    expect([low.shape, high.shape]).toEqual([undefined, undefined]);
    const [, half] = ok(separate(...ringAt(s, 7)));
    expect(standsOn(shapeOf(pieceOf(b, half, 3)!)!, t.block(2))).toBe(true);
    expect(refusal([low, high, t.block(2)], [b, t.block(2)])).toBeNull();
  });
});
