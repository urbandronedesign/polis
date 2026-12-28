/** The survey on the maquette: signs on stems, view cones and routes laid on the ground, lifted sketches draped over it. */

import * as THREE from 'three';
import type { Frame, Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import type { Item, Layer } from './model';
import { lookOf, symbolSvg, viewCone } from './show';

const STEM = 9;
type Url = (i: Item, which: 'file' | 'ink') => Promise<string | null>;

const picture = (url: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = url; });

export function createFieldScene(stage: Stage3D, frame: Frame, url: Url) {
  const root = new THREE.Group();
  root.name = 'releve';
  stage.scene.add(root);
  let turn = 0;
  let pins: { sprite: THREE.Sprite; id: string }[] = [];
  const looks = new Map<string, Promise<THREE.Texture>>();

  function wipe(): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Sprite)) return;
      if (!(o instanceof THREE.Sprite)) o.geometry.dispose();
      const m = o.material as THREE.Material & { map?: THREE.Texture | null };
      if (m.map && !m.map.userData.kept) m.map.dispose();
      m.dispose();
    });
    root.clear();
    pins = [];
  }
  const texture = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  function sign(look: ReturnType<typeof lookOf>, before: boolean): Promise<THREE.Texture> {
    const key = `${look.color} ${look.symbol} ${before}`;
    let t = looks.get(key);
    if (!t) looks.set(key, t = picture(`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-13 -13 26 26">${symbolSvg(look, 11, before)}</svg>`)}`).then((i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      c.getContext('2d')!.drawImage(i, 0, 0, 96, 96);
      const made = texture(c);
      made.userData.kept = true;
      return made;
    }));
    return t;
  }
  const small = async (u: string, side: number): Promise<THREE.Texture> => {
    const i = await picture(u);
    const k = Math.min(1, side / Math.max(i.naturalWidth, i.naturalHeight));
    const c = document.createElement('canvas');
    [c.width, c.height] = [Math.max(1, Math.round(i.naturalWidth * k)), Math.max(1, Math.round(i.naturalHeight * k))];
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    return texture(c);
  };

  /** `soil`: altitude of the ground at a point. `half`: half side of the ground shown; nothing is drawn beyond. */
  async function show(items: Item[], layer: Layer | null, soil: (p: Pt) => number, half: number, chosen: string | null): Promise<{ drawn: number; away: number }> {
    const mine = ++turn;
    const datum = stage.datum();
    const at3 = (p: Pt, up = 0) => new THREE.Vector3(p[0], soil(p) - datum + up, -p[1]);
    const next: THREE.Object3D[] = [];
    const signs: typeof pins = [];
    const inside = (p: Pt) => Math.abs(p[0]) < half && Math.abs(p[1]) < half;
    let away = 0;
    const drawnLine = (pts: Pt[], color: string, loop = false) => {
      // Cut every 3 m, to lie on the slope.
      const all: THREE.Vector3[] = [];
      const closed = loop ? [...pts, pts[0]] : pts;
      closed.slice(1).forEach((b, i) => { const a = closed[i]; const s = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 0; k <= s; k++) { const p: Pt = [a[0] + ((b[0] - a[0]) * k) / s, a[1] + ((b[1] - a[1]) * k) / s]; if (inside(p)) all.push(at3(p, 0.5)); } });
      if (all.length < 2) return;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(all), new THREE.LineDashedMaterial({ color, dashSize: 2.2, gapSize: 1.2, toneMapped: false }));
      line.computeLineDistances();
      next.push(line);
    };
    for (const i of items) {
      if (!i.where) continue;
      const p = frame.toLocal(i.where.at);
      if (!inside(p)) { away++; continue; }
      const look = lookOf(i, layer);
      const c = viewCone(i)?.map((x) => frame.toLocal(x));
      if (c) {
        const g = new THREE.BufferGeometry().setFromPoints(c.slice(1, -1).flatMap((b, k, arc) => (k ? [at3(c[0], 0.4), at3(b, 0.4), at3(arc[k - 1], 0.4)] : [])));
        next.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: look.color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
        drawnLine(c.slice(0, -1), look.color, true);
      }
      if (i.route) drawnLine(i.route.map((x) => frame.toLocal(x)), look.color);
      if (i.count?.across) drawnLine(i.count.across.map((x) => frame.toLocal(x)), look.color);
      if (i.ink && i.corners) {
        const u = await url(i, 'ink').catch(() => null);
        if (mine !== turn) return { drawn: 0, away };
        const map = u && await small(u, 2048).catch(() => null);
        if (map) {
          const q = i.corners.map((x) => frame.toLocal(x));
          const N = 40;
          const g = new THREE.PlaneGeometry(1, 1, N, N);
          const pos = g.attributes.position as THREE.BufferAttribute;
          for (let v = 0; v < pos.count; v++) {
            const [s, t] = [(v % (N + 1)) / N, Math.floor(v / (N + 1)) / N];
            const xy = [0, 1].map((d) => (q[0][d] * (1 - s) + q[1][d] * s) * (1 - t) + (q[3][d] * (1 - s) + q[2][d] * s) * t) as Pt;
            const a = at3(xy, 0.35);
            pos.setXYZ(v, a.x, a.y, a.z);
          }
          next.push(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
        }
      }
      const thumbUrl = i.kind === 'photo' && i.file ? await url(i, 'file').catch(() => null) : null;
      const thumb = thumbUrl ? await small(thumbUrl, 256).catch(() => null) : null;
      const map = thumb ?? await sign(look, !!i.before);
      if (mine !== turn) { thumb?.dispose(); return { drawn: 0, away }; }
      const img = map.image as HTMLCanvasElement;
      const h = (thumb ? 0.075 : 0.045) * (i.id === chosen ? 1.35 : 1);
      // The same size on the screen from near and far; hidden behind buildings, as a post would be, but the chosen one.
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: i.id !== chosen, toneMapped: false }));
      sprite.scale.set((h * img.width) / img.height, h, 1);
      sprite.center.set(0.5, 0);
      sprite.position.copy(at3(p, STEM));
      sprite.renderOrder = 5;
      next.push(sprite, new THREE.Line(new THREE.BufferGeometry().setFromPoints([at3(p), at3(p, STEM)]), new THREE.LineBasicMaterial({ color: look.color, toneMapped: false })));
      signs.push({ sprite, id: i.id });
    }
    wipe();
    root.add(...next);
    pins = signs;
    stage.render();
    return { drawn: signs.length, away };
  }
  return {
    show,
    clear(): void { turn++; wipe(); stage.render(); },
    /** The sign under a point of the screen, nearest first. */
    at(ray: THREE.Raycaster): string | null {
      ray.far = Infinity;
      const hit = ray.intersectObjects(pins.map((p) => p.sprite), false)[0];
      return pins.find((p) => p.sprite === hit?.object)?.id ?? null;
    },
    dispose(): void { turn++; wipe(); stage.scene.remove(root); looks.forEach((t) => void t.then((x) => x.dispose(), () => {})); stage.render(); },
  };
}
