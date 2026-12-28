/** Texts of the plan written over the model: "R+3+C", the code of a zone. They face the reader and never pile up. */

import type { Mark } from '../map-layers/model';
import { svgOf } from '../map-layers/pictures';
import { el } from '../ui/dom';
import type { Pt } from '../volume/frame';

/** Enough to read a street, few enough to see the model. */
const MOST = 36;
/** The same text again only this far away (px): one zone is said once. */
const APART = 110;

export interface Tag { mark: Mark; /** Height over the zero of the view (m). */ up: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Shown extends Box { text: string; svg: string }

const meet = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Which texts have room, best rank first. `at`: where each stands in the view, null when out of sight. Pure. */
export function chosen<T extends { text: string; w: number; h: number; rank: number }>(all: T[], at: (t: T) => Pt | null, view: { w: number; h: number }, taken: Box[], most = MOST): (T & Box)[] {
  const out: (T & Box)[] = [];
  for (const t of [...all].sort((a, b) => a.rank - b.rank)) {
    if (out.length >= most) break;
    const p = at(t);
    if (!p) continue;
    const box = { x: Math.round(p[0] - t.w / 2), y: Math.round(p[1] - t.h / 2), w: t.w, h: t.h };
    if (box.x < 2 || box.y < 2 || box.x + box.w > view.w - 2 || box.y + box.h > view.h - 2) continue;
    if (taken.some((b) => meet(box, b)) || out.some((b) => meet(box, b) || (b.text === t.text && Math.hypot(b.x - box.x, b.y - box.y) < APART))) continue;
    out.push({ ...t, ...box });
  }
  return out;
}

export function createNames(host: HTMLElement) {
  const root = el('div', { class: 'dv-names', 'aria-hidden': 'true' });
  host.append(root);
  let all: { text: string; svg: string; w: number; h: number; rank: number; at: Pt; up: number; node: HTMLElement }[] = [];
  let shown: Shown[] = [];
  return {
    set(tags: Tag[]): void {
      root.replaceChildren();
      shown = [];
      all = tags.map(({ mark, up }) => {
        const svg = svgOf(mark.svg);
        const node = el('img', { alt: '', width: mark.svg.w, height: mark.svg.h, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, hidden: true });
        return { text: mark.svg.text?.text ?? mark.svg.id, svg, w: mark.svg.w, h: mark.svg.h, rank: mark.rank, at: mark.at, up, node };
      });
      root.append(...all.map((x) => x.node));
    },
    lay(project: (p: Pt, up: number) => Pt | null): void {
      if (!all.length) return;
      const own = host.getBoundingClientRect();
      const taken = [...host.querySelectorAll<HTMLElement>('.vw-tools > *, .vt-name.shown, .dv-here:not([hidden]), .vw-credit:not([hidden])')].map((n): Box => {
        const b = n.getBoundingClientRect();
        return { x: b.left - own.left - 3, y: b.top - own.top - 3, w: b.width + 6, h: b.height + 6 };
      });
      const got = chosen(all, (x) => project(x.at, x.up), { w: own.width, h: own.height }, taken);
      const kept = new Map(got.map((x) => [x.node, x]));
      for (const x of all) {
        const b = kept.get(x.node);
        x.node.hidden = !b;
        if (b) x.node.style.transform = `translate(${b.x}px, ${b.y}px)`;
      }
      shown = got.map(({ x, y, w, h, text, svg }) => ({ x, y, w, h, text, svg }));
    },
    shown: (): Shown[] => shown,
    dispose(): void { root.remove(); },
  };
}
