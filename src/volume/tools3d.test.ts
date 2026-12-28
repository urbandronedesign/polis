import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Block } from './blocks';
import { createModel } from './model';
import { createTools } from './tools3d';

/** The tools seen from straight above: a pixel is a metre. One volume of 10 m, and a second beside it. */
function above(more: Partial<Block> = {}) {
  const canvas = Object.assign(new EventTarget(), { style: { cursor: '' }, setPointerCapture() {}, focus() {} });
  const at = (x: number): Block => ({ id: x / 20 + 1, outline: [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]], holes: [], from: 0, levels: 3, floorH: 3, ...more });
  const model = createModel({ blocks: [at(0), at(20)], baseZ: 0, testRule: false, testSides: [] });
  const meshes = () => model.project.blocks.map((b) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 10).toNonIndexed());
    mesh.position.set(b.outline[0][0] + 5, 4.5, -b.outline[0][1] - 5);
    mesh.updateMatrixWorld();
    mesh.userData.block = b.id;
    return mesh;
  });
  let [hint, camera] = ['', true];
  const tools = createTools({
    canvas: canvas as unknown as HTMLCanvasElement, model, parcel: [[-50, -50], [50, -50], [50, 50], [-50, 50]],
    aim: (ray, x, y) => ray.set(new THREE.Vector3(x, 100, -y), new THREE.Vector3(0, -1, 0)),
    pixelSize: () => 0.0001, volumes: meshes, context: () => [], base: () => 0,
    holdCamera: (held) => { camera = !held; }, drawButtons() {}, show() {}, hooks: { onTool() {}, onHint: (t) => { hint = t; }, onMeasure() {} },
  });
  const say = (type: string, x: number, y: number, pointerType = 'mouse', pointerId = 1) =>
    canvas.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId, pointerType, isPrimary: true, altKey: false }));
  return { model, tools, say, hint: () => hint, camera: () => camera, x: (id: number) => model.project.blocks.find((b) => b.id === id)!.outline[0][0] };
}

it('another tool chosen in the middle of a pull ends it as a hand would, by mouse and by finger', () => {
  for (const pointerType of ['mouse', 'touch']) for (const next of ['rect', 'push', 'measure'] as const) {
    const { model, tools, say, camera, x } = above();
    tools.setTool('move');
    say('pointerdown', 5, 5, pointerType);
    for (let i = 1; i < 12; i++) say('pointermove', 5 - i * 2, 5, pointerType);
    expect([model.isHeld(1), camera()]).toEqual([true, false]);
    const there = x(1);
    expect(there).toBeLessThan(-5);
    tools.setTool(next); // the key, or the other person's finger
    expect([model.busy(), model.isHeld(1), camera()]).toEqual([false, false, true]);
    say('pointermove', 60, 5, pointerType);
    say('pointerup', 60, 5, pointerType);
    expect([x(1), model.project.blocks.length]).toEqual([there, 2]);
    // The next pull works, and each is one step.
    tools.setTool('move');
    say('pointerdown', 25, 5, pointerType);
    for (let i = 1; i < 12; i++) say('pointermove', 25, 5 + i * 2, pointerType);
    say('pointerup', 25, 27, pointerType);
    expect(model.project.blocks[1].outline[0][1]).toBeGreaterThan(5);
    model.undo();
    expect([model.project.blocks[1].outline[0][1], x(1)]).toEqual([0, there]);
    model.undo();
    expect([x(1), model.canUndo()]).toEqual([0, false]);
  }
});
it('a number typed after another volume was picked in the list is for that one', () => {
  const { model, tools, say, x } = above();
  tools.setTool('move');
  say('pointerdown', 5, 5);
  for (let i = 1; i < 6; i++) say('pointermove', 5, 5 + i * 2);
  say('pointerup', 5, 15);
  const first = model.project.blocks[0];
  model.select({ block: 2 });
  expect(tools.typed('12')).toBeNull();
  expect([model.project.blocks[0] === first, model.project.blocks[1].levels, x(2)]).toEqual([true, 4, 20]);
});
it('a size with something left over draws nothing', () => {
  const { model, tools, say } = above();
  tools.setTool('rect');
  say('pointerdown', -20, -20);
  say('pointerup', -20, -20);
  for (const t of ['12 × 8 × 3', '-12 × 8', '12']) expect(tools.typed(t)).toMatch(/Tapez/);
  expect(model.project.blocks).toHaveLength(2);
  expect(tools.typed('12,50 × 8')).toBeNull();
  expect(model.project.blocks).toHaveLength(3);
});
it('says what is picked after a cut: a part, or the whole group', () => {
  for (const [more, words] of [[{}, 'Une partie est choisie.'], [{ group: 1 }, 'Tout le groupe est choisi.']] as const) {
    const { model, tools, say, hint } = above(more);
    model.select({ block: 1 });
    tools.setTool('split');
    for (const y of [-3, 14]) { say('pointermove', 5, y); say('pointerdown', 5, y); say('pointerup', 5, y); }
    expect(model.project.blocks).toHaveLength(3);
    expect(hint()).toContain(words);
  }
});
