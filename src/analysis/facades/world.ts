/**
 * What stands around, for rays: buildings, project, trees and terrain, with the shapes and the tree rules of the ground maps
 * (src/simulation), so that a wall and the ground before it agree. Used by the façades, the roofs and the views. Pure.
 */

import type { Pt } from '../../volume/frame';
import { groundAt, groundNear, highestOf, type Ground, type Patch } from '../../volume/site3d';
import { Crowns, meshOf, type Mesh } from '../../simulation/bvh';
import { earthHides, workedOf, type Worked } from '../../simulation/earth';
import { THROUGH } from '../../simulation/engine';
import type { SimTree, Triangles } from '../../simulation/shapes';

export type Who = 'voisin' | 'parcelle' | 'projet';
/** A slice of a building between two altitudes: a real floor of the project, or 3 m of a building whose floors nobody knows. */
export interface Band { z0: number; z1: number; name: string }
export interface Solid {
  tri: Triangles;
  who: Who;
  /** Walls are read, not only their shade. */
  walls: boolean;
  /** Roof read: the project's, or a measured one good enough. */
  roof: boolean;
  bands: Band[];
}
/** What does not move while the project is drawn. */
export interface Around {
  lon: number;
  lat: number;
  parcel: Pt[];
  solids: Solid[];
  /** Buildings of the parcel: they stand today, and beside the project only when `stands`. */
  existing: Solid[];
  stands: boolean;
  ground: Ground | null;
  flatZ: number;
  trees: SimTree[];
}
export interface Drawn {
  solids: Solid[];
  /** Trees of the parcel, today and beside the project. */
  treesBefore: SimTree[];
  trees: SimTree[];
  /** The parcel's ground once the earth is moved; absent when it is left as it is. */
  finished?: Patch | null;
}

const crownsOf = (t: SimTree[]) => new Crowns(t);

export class World {
  readonly around: Mesh;
  readonly existing: Mesh;
  readonly crowns: Crowns;
  own = meshOf([]);
  ownTrees = crownsOf([]);
  oldTrees = crownsOf([]);
  drawn: Drawn = { solids: [], trees: [], treesBefore: [] };
  /** The parcel's ground apart, when the project moves the earth. */
  worked: Worked | null = null;
  /** Highest point of the terrain, in either state. */
  top: number;
  private readonly natural: number;
  private last = -1;

  constructor(readonly site: Around) {
    this.around = meshOf(site.solids);
    this.existing = meshOf(site.existing);
    this.crowns = crownsOf(site.trees);
    this.top = this.natural = site.ground ? highestOf(site.ground) : site.flatZ;
  }

  setProject(d: Drawn): void {
    this.drawn = d;
    this.own = meshOf(d.solids);
    this.ownTrees = crownsOf(d.trees);
    // Same trees, but not at the same height once the earth is moved.
    this.oldTrees = !d.finished && d.trees.length === d.treesBefore.length ? this.ownTrees : crownsOf(d.treesBefore);
    this.worked = this.site.ground && d.finished ? workedOf(this.site.ground, d.finished) : null;
    this.top = Math.max(this.natural, this.worked?.after ?? -Infinity);
  }

  /** `project`: beside the project, where the earth may be moved. */
  groundZ(p: Pt, project = false): number {
    return this.site.ground ? groundAt((project && this.worked?.ground) || this.site.ground, p) : this.site.flatZ;
  }
  /** Is the ground of the parcel in the way, in one state? Always false when the earth is left as it is: `blocked` then counts it. `was`: height of the same point before. */
  earth(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, project: boolean, was = oz): boolean {
    return !!this.worked && earthHides(this.worked, this.site.ground!, ox, oy, oz, dx, dy, dz, project, was);
  }

  /** Is a neighbour or the terrain in the way? The ground of a worked parcel is left to `earth`. The neighbour met last is tried first: the next cell is most often behind the same one. */
  blocked(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): boolean {
    if (this.last >= 0 && this.around.hits(this.last, ox, oy, oz, dx, dy, dz)) return true;
    const hit = this.around.any(ox, oy, oz, dx, dy, dz);
    if (hit >= 0) { this.last = hit; return true; }
    return this.relief(ox, oy, oz, dx, dy, dz);
  }

  /** The loaded terrain in the way: same strides as the ground maps (simulation/engine.ts). */
  private relief(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): boolean {
    const g = this.site.ground;
    const flat = Math.sqrt(dx * dx + dy * dy);
    if (!g || flat < 1e-6) return false;
    const rise = dz / flat;
    const reach = Math.min((this.natural - oz) / Math.max(rise, 1e-6), 2 * g.half);
    const [ux, uy] = [dx / flat, dy / flat];
    for (let t = 3; t < reach; t += t < 40 ? 2.5 : 6) {
      const [x, y] = [ox + ux * t, oy + uy * t];
      if (x > g.half || x < -g.half || y > g.half || y < -g.half) return false;
      if (groundNear(g, x, y) > oz + rise * t + 0.15 && !this.worked?.on(x, y)) return true;
    }
    return false;
  }
}

/** Share of the light, or of the sight, left after the crowns of a note, for a share of time in leaf. */
export function passing(leaf: number): Float32Array {
  const out = new Float32Array(128);
  for (let v = 0; v < 128; v++) {
    const [leafy, green] = [v & 15, v >> 4];
    out[v] = THROUGH.leaf ** green * (leaf * THROUGH.leaf ** leafy + (1 - leaf) * THROUGH.bare ** leafy);
  }
  return out;
}
