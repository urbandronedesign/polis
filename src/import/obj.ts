/** Wavefront .obj: vertices and faces only. three's own reader fills an L-shaped face as if it were convex. */

import { ShapeUtils, Vector2 } from 'three';
import { BadModel, counter, DAMAGED, type Raw } from './raw';

export function readObj(text: string): Raw {
  const at: number[] = [];
  const index: number[] = [];
  const count = counter();
  let from = 0;
  while (from < text.length) {
    let to = text.indexOf('\n', from);
    if (to < 0) to = text.length;
    let line = text.slice(from, to).trim();
    from = to + 1;
    if (line.endsWith('\\')) {
      // In pieces: joining as it goes would take hours on a file made of continued lines.
      const pieces = [line.slice(0, -1)];
      for (let more = true; more && from < text.length; from = to + 1) {
        to = text.indexOf('\n', from);
        if (to < 0) to = text.length;
        const next = text.slice(from, to).trim();
        more = next.endsWith('\\');
        pieces.push(more ? next.slice(0, -1) : next);
      }
      line = pieces.join(' ');
    }
    if (line.startsWith('v ') || line.startsWith('v\t')) {
      const p = line.split(/\s+/, 4);
      at.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (line.startsWith('f ') || line.startsWith('f\t')) {
      const n = at.length / 3;
      const face = line.split(/\s+/).slice(1).map((c) => {
        const i = parseInt(c, 10);
        return i < 0 ? n + i : i - 1;
      });
      if (face.some((i) => !(i >= 0 && i < n))) throw new BadModel(DAMAGED);
      if (face.length < 3) continue;
      count(face.length - 2);
      if (face.length === 3) index.push(...face);
      else for (const t of triangulate(face, at)) for (const k of t) index.push(face[k]);
    }
  }
  if (!index.length) throw new BadModel('Aucun volume dans ce fichier .obj : il ne contient pas de faces.');
  return {
    parts: [{ position: Float64Array.from(at), index: Uint32Array.from(index), normal: null, matrix: null, colour: 0xffffff, opacity: 1 }],
    unit: null, up: 'y',
    notes: ['Un .obj ne dit ni son unité ni son axe vertical : vérifiez les dimensions. Ses couleurs ne sont pas lues.'],
  };
}

/** Seen along its largest side, so that no area is lost. */
function triangulate(face: number[], at: number[]): number[][] {
  const n = [0, 0, 0];
  face.forEach((a, i) => {
    const b = face[(i + 1) % face.length];
    for (let k = 0; k < 3; k++) {
      const [u, v] = [(k + 1) % 3, (k + 2) % 3];
      n[k] += (at[3 * a + u] - at[3 * b + u]) * (at[3 * a + v] + at[3 * b + v]);
    }
  });
  const k = n.reduce((m, v, i) => (Math.abs(v) > Math.abs(n[m]) ? i : m), 0);
  const [u, v] = n[k] < 0 ? [(k + 2) % 3, (k + 1) % 3] : [(k + 1) % 3, (k + 2) % 3];
  const [ou, ov] = [at[3 * face[0] + u], at[3 * face[0] + v]];
  return ShapeUtils.triangulateShape(face.map((i) => new Vector2(at[3 * i + u] - ou, at[3 * i + v] - ov)), []);
}
