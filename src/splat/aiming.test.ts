import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createModel, oneBlock } from '../volume/model';
import { createTools, type Tool } from '../volume/tools3d';

/** The drawing tools seen from straight above: a pixel is a metre. */
function above(tool: Tool) {
  const canvas = Object.assign(new EventTarget(), { style: { cursor: '' }, setPointerCapture() {}, focus() {} });
  const model = createModel({ blocks: oneBlock([[0, 0], [10, 0], [10, 10], [0, 10]], 3, 3), baseZ: 0, testRule: false, testSides: [] });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 10).toNonIndexed());
  mesh.position.set(5, 4.5, -5);
  mesh.updateMatrixWorld();
  mesh.userData.block = 1;
  let left = '';
  let hint = '';
  const tools = createTools({
    canvas: canvas as unknown as HTMLCanvasElement, model, parcel: [[-50, -50], [50, -50], [50, 50], [-50, 50]],
    aim: (ray, x, y) => ray.set(new THREE.Vector3(x, 100, -y), new THREE.Vector3(0, -1, 0)),
    pixelSize: () => 0.01, volumes: () => [mesh], context: () => [], base: () => 0,
    holdCamera() {}, drawButtons: (on) => { left = on ? 'draws' : 'turns'; }, show() {}, hooks: { onTool() {}, onHint: (t) => { hint = t; }, onMeasure() {} },
  });
  tools.setTool(tool);
  const say = (type: string, x: number, y: number, pointerType = 'mouse') => canvas.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType, isPrimary: true }));
  const click = (x: number, y: number) => { say('pointerdown', x, y); say('pointerup', x, y); };
  return { model, tools, say, click, left: () => left, hint: () => hint };
}

it('pointing at the scan draws nothing with Rectangle or Polygone; the tool is there again after', () => {
  for (const tool of ['rect', 'poly'] as const) {
    const { model, tools, click, left } = above(tool);
    const start = model.project;
    tools.setAiming('point', true);
    expect(left()).toBe('turns');
    for (const [x, y] of [[20, 20], [30, 20], [30, 32], [20, 20]]) click(x, y);
    expect([model.project === start, tools.busy()]).toEqual([true, false]);
    tools.setTool(tool); // its key, pressed meanwhile
    expect(left()).toBe('turns');
    tools.setAiming('point', false);
    expect(left()).toBe('draws');
    for (const [x, y] of tool === 'rect' ? [[20, 20], [30, 32]] : [[20, 20], [30, 20], [30, 32], [20, 20]]) click(x, y);
    expect(model.project.blocks).toHaveLength(2);
  }
});
it('pointing gives up a drawing already begun', () => {
  const { tools, click } = above('rect');
  click(20, 20);
  expect(tools.busy()).toBe(true);
  tools.setAiming('point', true);
  expect(tools.busy()).toBe(false);
});
it('dragging over the roof while pointing adds no floor', () => {
  for (const on of [true, false]) {
    const { model, tools, say } = above('push');
    tools.setAiming('point', on);
    say('pointerdown', 5, 5);
    expect(model.isHeld(1)).toBe(!on);
    say('pointerup', 5, 5);
    expect(model.selected?.block).toBe(on ? undefined : 1);
  }
});
it('a crop being drawn rests the tools too, for a mouse and for a finger sweeping over the roof', () => {
  for (const pointerType of ['mouse', 'touch']) {
    const { model, tools, say, hint } = above('push');
    const start = model.project;
    const sweep = () => {
      say('pointerdown', 5, 5, pointerType);
      for (let i = 1; i < 12; i++) say('pointermove', 5 + i * 3, 5, pointerType);
      const held = model.isHeld(1);
      say('pointerup', 38, 5, pointerType);
      return held;
    };
    tools.setAiming('crop', true);
    expect(hint()).toMatch(/Découpe du scan/);
    expect([sweep(), model.project === start, model.selected]).toEqual([false, true, null]);
    tools.setAiming('crop', false);
    expect(hint()).not.toMatch(/Découpe/);
    sweep();
    expect(model.selected?.block).toBe(1);
  }
});
it('the end of one does not give the tools back while the other goes on', () => {
  for (const [first, then] of [['point', 'crop'], ['crop', 'point']] as const) {
    const { model, tools, click, left } = above('rect');
    const start = model.project;
    tools.setAiming(first, true);
    tools.setAiming(then, true);
    tools.setAiming(first, false);
    tools.setAiming(first, false);
    for (const [x, y] of [[20, 20], [30, 32]]) click(x, y);
    expect([left(), model.project === start]).toEqual(['turns', true]);
    tools.setAiming(then, false);
    expect(left()).toBe('draws');
  }
});
