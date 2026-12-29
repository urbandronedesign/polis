/** A comparison laid on the model with the layers that exist: the ground's cells of « Soleil et climat », the walls' cells of the façades. */

import * as THREE from 'three';
import { createCells3D, rimOf } from '../facades/layer';
import { heading, SHOWN } from '../windfield/site';
import type { Scale } from '../../simulation/classes';
import { createLayer3D } from '../../simulation/layer3d';
import { colour, type Stage3D } from '../../volume/scene3d';
import { groundAt, type Ground } from '../../volume/site3d';
import { codeOf, LESS, NOTHING, UNKNOWN, type Answer, type State, type View } from './compare';

/** Fixed, as all colours of data. « Less » is striped in two blues: it is not told by its hue alone. */
export const CHANGE_COLOURS = ['#f47230', '#ede9de', '#0f4a96'];
export const STRIPE = '#84b9f3';
export const NOT_KNOWN = '#9a9a9a';

export interface Spot { surface: string; cell: number }

export function createPainter(stage: Stage3D) {
  const floor = createLayer3D(stage);
  const walls = createCells3D(stage, 'et-si');
  let arrow: THREE.ArrowHelper | null = null;
  let now: Answer | null = null;
  let turn = 0;
  /** The project is shown: its ground may be elsewhere. */
  let beside = false;
  const noArrow = () => { if (arrow) { stage.scene.remove(arrow); arrow.dispose(); arrow = null; } };

  function show(x: Answer, state: State, view: View, from: number | null, ground: Ground | null, flatZ: number): void {
    beside = state === 'avec';
    if (x !== now) { now = x; turn++; floor.forget(); }
    const colours = view === 'change' ? CHANGE_COLOURS : x.scale.colours;
    // Colours only: the classes, then the second stripe, then what is not known.
    const [stripe, unknown] = [colours.length, colours.length + 1];
    const palette: Scale = { title: '', unit: '', digits: 0, labels: [], from: Array.from({ length: colours.length + 2 }, (_, i) => i), colours: [...colours, STRIPE, NOT_KNOWN] };
    const paintOf = (code: number, odd: boolean) => (code === NOTHING ? NaN : code === UNKNOWN ? unknown : view === 'change' && code === LESS && odd ? stripe : code);

    const flat = x.surfaces.flatMap((s) => {
      const [t, r] = [s.states[state], s.ground];
      if (!t || !r) return [];
      const wide = Math.max(2, Math.round(3 / r.cell));
      const values = Float32Array.from(t.a, (_, i) => paintOf(codeOf(x, t, view, i), Math.floor(((i % r.w) + Math.floor(i / r.w)) / wide) % 2 === 1));
      return [{ group: 'sol' as const, key: `et-si ${turn}`, receivers: r, values, before: null, current: null, calm: null, moved: state === 'avec' ? s.moved ?? null : null }];
    });
    if (flat.length) floor.show(flat, palette, 'avec'); else floor.hide();

    walls.show(new Map(x.surfaces.flatMap((s) => {
      const [t, c] = [s.states[state], s.walls];
      if (!t || !c) return [];
      return [[s.id, { tri: c.tri, of: c.of, colour: (i: number) => { const v = paintOf(codeOf(x, t, view, i), i % 2 === 1); return Number.isNaN(v) ? null : palette.colours[v]; } }] as const];
    })));

    noArrow();
    if (from !== null) {
      const a = heading(from);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [e, n] = [-(SHOWN + 42) * c, -(SHOWN + 42) * s];
      const z = (ground ? groundAt(ground, [e, n]) : flatZ) - stage.datum() + 8;
      arrow = new THREE.ArrowHelper(new THREE.Vector3(c, 0, -s), new THREE.Vector3(e, z, -n), 38, colour('--ink'), 18, 14);
      stage.scene.add(arrow);
    }
    stage.render();
  }

  return {
    show,
    pick(x: number, y: number): Spot | null {
      const wall = walls.pick(x, y);
      if (wall) return { surface: wall.id, cell: wall.cell };
      const hit = floor.pick(x, y);
      const r = hit && now?.surfaces.find((s) => s.ground)?.ground;
      if (!hit || !r) return null;
      return { surface: 'sol', cell: Math.round((hit.p[1] - r.pos[1]) / r.cell) * r.w + Math.round((hit.p[0] - r.pos[0]) / r.cell) };
    },
    mark(spot: Spot | null): void {
      const s = spot && now?.surfaces.find((x) => x.id === spot.surface);
      const [r, c] = [s?.ground, s?.walls];
      const i = spot?.cell ?? 0;
      const at = (beside && s?.moved?.pos) || r?.pos;
      floor.mark(at ? [at[3 * i], at[3 * i + 1], at[3 * i + 2]] : null);
      walls.outline(c ? rimOf(c.tri, c.of, (k) => k === i) : null);
    },
    hide(): void { now = null; noArrow(); floor.forget(); floor.hide(); walls.hide(); },
    dispose(): void { noArrow(); floor.dispose(); walls.dispose(); },
  };
}
