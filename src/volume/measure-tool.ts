/** « Mesurer »: a distance between two points, an angle and a flat area from three. Nothing is kept with the drawing. */

import * as THREE from 'three';
import { usesFingers } from '../ui/touch';
import { ringsOf, topOf } from './blocks';
import type { Pt } from './frame';
import type { Gizmo } from './gizmo';
import { m2 } from './ops';
import type { Pointing } from './tool-types';

export function createMeasure({ h, ray, aim, onPlane }: Pointing, gizmo: () => Gizmo | null) {
  const { model, hooks } = h;
  let measured: { p: Pt; z: number }[] = [];

  /** A corner or a middle near the pointer, on the ground, a floor or a roof; else the surface under it. */
  function measurePoint(e: { clientX: number; clientY: number }): { p: Pt; z: number; label?: string } | null {
    aim(e);
    const hit = ray.intersectObjects([...h.volumes(), ...h.context()], false)[0];
    const ground = hit ? null : onPlane(0);
    const far = hit?.distance ?? ground?.distanceTo(ray.ray.origin) ?? 900;
    let best: { p: Pt; z: number; label?: string } | null = null;
    let d = usesFingers() ? 20 : 11;
    const offer = (p: Pt, z: number, label: string) => {
      const s = h.screen?.(p, z);
      if (!s) return;
      const k = Math.hypot(s[0] - e.clientX, s[1] - e.clientY);
      if (k >= d || new THREE.Vector3(p[0], h.base() + z, -p[1]).distanceTo(ray.ray.origin) > far + 2) return;
      [best, d] = [{ p, z, label }, k];
    };
    const ring = (r: Pt[], z: number, name: string) => r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      offer(a, z, `angle ${name}`);
      offer([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z, `milieu, ${name}`);
    });
    ring(h.parcel, 0, 'de la parcelle');
    model.project.blocks.forEach((b, i) => { for (const r of ringsOf(b)) for (const z of [b.from, topOf(b)]) ring(r, z, `du volume ${i + 1}`); });
    for (const n of h.neighbours?.() ?? []) {
      if (n.onParcel || !Number.isFinite(n.groundZ) || !n.ring.some((q) => Math.hypot(q[0], q[1]) < 150)) continue;
      for (const z of [0, ...(n.height ? [n.height] : [])]) ring(n.ring, n.groundZ - model.project.baseZ + z, 'du voisin (IGN)');
    }
    if (best) return best;
    const own = hit?.object.userData.block !== undefined;
    if (h.ownOnly && !own) return null;
    const q = hit?.point ?? ground;
    return q && q.distanceTo(ray.ray.origin) < 900 ? { p: [q.x, -q.z], z: q.y - h.base() } : null;
  }
  const flatArea = (l: { p: Pt }[]) => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a.p[0] * b.p[1] - b.p[0] * a.p[1]; }, 0)) / 2;
  function readMeasure(next: { p: Pt; z: number } | null): string {
    const l = next ? [...measured, next] : measured;
    if (l.length < 2) { gizmo()?.extra(l.length ? { path: [], dots: l.map((x) => [x.p, x.z]), tags: [] } : null); return ''; }
    const tags = l.slice(1).map((b, i) => {
      const a = l[i];
      const [flat, up] = [Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), b.z - a.z];
      return { at: [[(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2], (a.z + b.z) / 2] as [Pt, number], text: `${m2(Math.hypot(flat, up))} m`, flat, up };
    });
    const { flat, up, text } = tags[tags.length - 1];
    let words = Math.abs(up) > 0.02 && flat > 0.02 ? `${text} (à plat ${m2(flat)} m, hauteur ${m2(Math.abs(up))} m)` : text;
    if (l.length > 2) {
      const [a, b, c] = l.slice(-3);
      const angle = Math.abs((((Math.atan2(a.p[1] - b.p[1], a.p[0] - b.p[0]) - Math.atan2(c.p[1] - b.p[1], c.p[0] - b.p[0])) * 180) / Math.PI + 540) % 360 - 180);
      words = `${words} · angle ${angle.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}° · surface à plat ${flatArea(l).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m²`;
    }
    gizmo()?.extra({ path: [[...l, ...(l.length > 2 ? [l[0]] : [])].map((x) => [x.p, x.z])], dots: l.map((x) => [x.p, x.z]), tags });
    return words;
  }
  function move(e: PointerEvent): void {
    const q = measurePoint(e);
    const words = measured.length ? readMeasure(q) : '';
    if (words) hooks.onMeasure(words.split(' (')[0].split(' · ')[0]);
    gizmo()?.guide(q?.label ? { at: q.p } : undefined, q?.z ?? 0);
    // Beside the pointer the length alone: all of it is in the line of help, clear of what is measured.
    if (words) hooks.onHint(`Mesure : ${words}.${again()}`);
    gizmo()?.say(words || q?.label ? { text: words.split(' (')[0].split(' · ')[0] || 'Départ', label: q?.label, copy: false } : null, e);
    gizmo()?.draw();
  }
  function click(e: PointerEvent): void {
    const q = measurePoint(e);
    if (!q) return hooks.onHint(h.ownOnly ? 'Ici, on ne mesure que vos volumes, la parcelle et les angles des bâtiments IGN : les conditions de Google interdisent de mesurer son image.' : 'Rien à mesurer ici.');
    const first = measured[0];
    if (measured.length > 2 && first && Math.hypot(q.p[0] - first.p[0], q.p[1] - first.p[1], q.z - first.z) < 0.01) { hooks.onHint(`Mesure : ${readMeasure(null)}.${again()}`); return; }
    measured = [...measured, { p: q.p, z: q.z }];
    const words = readMeasure(null);
    gizmo()?.guide(undefined, 0);
    gizmo()?.say(null);
    hooks.onHint(words ? `Mesure : ${words}.${again()}` : 'Point suivant…');
    hooks.onDrawing?.(measured.length);
    if (words) hooks.onMeasure(words.split(' (')[0].split(' · ')[0]);
  }
  const again = () => (usesFingers() ? '' : ' Échap : recommencer.');

  function clear(): void { measured = []; gizmo()?.extra(null); gizmo()?.guide(undefined, 0); gizmo()?.say(null); }

  return { move, click, clear, count: () => measured.length, /** What is placed, drawn again without the pointer. */ redraw: () => { readMeasure(null); } };
}
