import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import type { Ground } from '../site3d';
import { grade, plotOf } from './grade';

const RULES = { margin: 2, fill: 1.5, cut: 1 };
import { createEarth, withoutHole } from './mesh';

const slope: Ground = { n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => 50 + 0.15 * (i % 161) * 2.5) };
const land: Pt[] = [[-21.3, -14.2], [19.7, -17.9], [24.1, 15.3], [-3.2, 12.4], [-18.8, 21.6]];

describe('mesh of the finished ground', () => {
  const plot = plotOf(slope, [land])!;
  const earth = createEarth(plot, 80, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
  earth.fill(grade(plot, [[[-6, -5], [6, -5], [6, 5], [-6, 5]]], 81, RULES)!);
  const mesh = earth.group.children[0] as THREE.Mesh;
  const [p, n, index] = [mesh.geometry.attributes.position, mesh.geometry.attributes.normal, mesh.geometry.index!];

  it('covers the opened cells exactly once, facing up', () => {
    let area = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k));
      const s = ((p.getX(b) - p.getX(a)) * (p.getZ(a) - p.getZ(c)) - (p.getX(c) - p.getX(a)) * (p.getZ(a) - p.getZ(b))) / 2;
      expect(s).toBeGreaterThan(-1e-3);
      area += s;
    }
    const { c0, c1, r0, r1 } = plot.hole;
    expect(area).toBeCloseTo((c1 - c0) * (r1 - r0) * 6.25, 0);
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.3);
  });
  it('opens as many cells in IGN’s ground', () => {
    const grid = new THREE.PlaneGeometry(400, 400, 160, 160);
    const { c0, c1, r0, r1 } = plot.hole;
    expect(withoutHole(grid.index!.array, 160, plot.hole)).toHaveLength(6 * (160 * 160 - (c1 - c0) * (r1 - r0)));
  });
});
