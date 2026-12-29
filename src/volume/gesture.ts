/**
 * One gesture on the model: a handle or a face held, moved, let go or given up. Whatever its length it is one
 * step to undo; Échap leaves nothing. A typed value can then correct it, from the drawing as it was before.
 */

import { ownChange, ringsOf, type Block } from './blocks';
import { array, withCarried } from './edits';
import type { Pt } from './frame';
import type { Model, Project } from './model';
import { ZERO, idsOf, isWhole, limitText, type Aim, type Op, type OpContext, type Value } from './ops';

export interface Said { text: string; label?: string; limit?: string; copy: boolean }
export interface Live { op: Op; ctx: OpContext; aim: Aim; copy: boolean; said: Said }

export type Gestures = ReturnType<typeof createGestures>;

export function createGestures(model: Model, onSay: (live: Live | null) => void) {
  let now: { live: Live; before: Project; mine: ReturnType<typeof ownChange>; letGo: (() => void)[]; mixed: boolean; done: boolean } | null = null;
  let last: { op: Op; ctx: OpContext; before: Project; after: Project; value: Value; copy: boolean; /** The way shown by the hand, for a number typed without a sign. */ shown: Value | null; sel: string } | null = null;
  const picked = () => JSON.stringify(model.selected);
  // Another volume picked, by any means: a number typed now is for that one.
  const unhear = model.subscribe(() => { if (last && last.sel !== picked()) last = null; });

  /** One and the same array during a gesture. */
  let own: Pt[][] | null = null;
  function say(op: Op, ctx: OpContext, aim: Aim, copy: boolean): Said {
    // Whole volumes go with what they carry, which may be what crosses the limit.
    const s = model.selected;
    const ids = s && isWhole(s) ? withCarried(model.project.blocks, idsOf(s)) : new Set(idsOf(s));
    const rings = model.project.blocks.filter((b) => ids.has(b.id)).flatMap(ringsOf);
    const flat = !['z', 'height'].includes(op.kind) && rings.length > 0;
    return { text: op.text(aim.value), label: aim.label, limit: flat ? limitText(rings, ctx.land ?? (own ??= [ctx.parcel])) : undefined, copy };
  }

  /** Puts the gesture's result in the drawing; an impossible one leaves the last possible. */
  function put(aim: Aim, copy: boolean): boolean {
    const g = now!;
    const { op, ctx } = g.live;
    const got = op.apply(aim.value, copy);
    if (!got) return false;
    const r = g.mine(model.project.blocks, got.blocks);
    if (!model.drag({ blocks: r.blocks })) {
      g.mine.refused();
      g.live = { ...g.live, said: { ...g.live.said, limit: model.why() } };
      onSay(g.live);
      return false;
    }
    g.mine.took(model.project.blocks);
    g.mixed ||= r.mixed;
    g.done = true;
    model.select(got.pick);
    g.live = { op, ctx, aim, copy, said: say(op, ctx, aim, copy) };
    onSay(g.live);
    return true;
  }

  /** The last step replaced by another. Words when it cannot be; the drawing is then as it was. */
  function swap(blocks: Block[], l: NonNullable<typeof last>): string | null {
    const was = model.selected;
    if (!model.undo()) return 'Quelqu’un tient un volume.';
    if (model.edit({ blocks })) return null;
    const why = model.why();
    model.redo();
    model.select(was);
    last = l;
    return why;
  }

  const gestures = {
    live: () => now?.live ?? null,
    /** False: someone holds one of these volumes. */
    start(op: Op, ctx: OpContext, finger: boolean): boolean {
      if (now) return false;
      const ids = idsOf(ctx.pick);
      if (ids.some((i) => model.isHeld(i))) return false;
      const aim: Aim = { value: op.kind === 'sx' || op.kind === 'sy' ? { v: 1, w: 0 } : ZERO };
      const letGo = [...withCarried(ctx.blocks, ids)].map((i) => model.hold(i, finger));
      now = {
        before: model.project, mine: ownChange(ctx.blocks), letGo, mixed: false, done: false,
        live: { op, ctx, aim, copy: false, said: { text: '', copy: false } },
      };
      return true;
    },
    to(raw: Value, tol: number | null, copy: boolean): void {
      if (!now) return;
      const twin = copy && now.live.op.copies;
      put(now.live.op.aim(raw, tol, twin), twin);
    },
    /** A value that is already exact (arrow keys). */
    set(value: Value): boolean { return !!now && put({ value }, false); },
    end(): void {
      const g = now;
      if (!g) return;
      now = null;
      g.letGo.forEach((f) => f());
      model.endDrag();
      const { op, ctx, aim, copy } = g.live;
      last = g.done && !g.mixed && model.project !== g.before ? { op, ctx, before: g.before, after: model.project, value: aim.value, copy, shown: aim.value, sel: picked() } : null;
      onSay(null);
    },
    drop(): void {
      const g = now;
      if (!g) return;
      now = null;
      g.letGo.forEach((f) => f());
      if (g.done) {
        model.dropDrag(g.mine(model.project.blocks, g.live.ctx.blocks).blocks);
        model.select(g.live.ctx.pick);
      }
      last = null;
      onSay(null);
    },
    /** A typed value, at once. Returns what is wrong, or null. */
    typed(op: Op, ctx: OpContext, text: string, copy = false, even = false): string | null {
      const value = op.parse(text);
      if (typeof value === 'string') return value;
      if (even && (op.kind === 'sx' || op.kind === 'sy')) value.w = 1;
      const before = model.project;
      const got = op.apply(value, copy && op.copies);
      if (!got) return 'Impossible : la forme se croiserait, ou un mur ferait moins de 0,50 m.';
      if (got.blocks === ctx.blocks) return 'Aucun changement.';
      if (!model.edit({ blocks: got.blocks })) return model.why();
      model.select(got.pick);
      last = { op, ctx, before, after: model.project, value, copy, shown: null, sel: picked() };
      return null;
    },
    /** The last gesture, if nothing else was drawn since. */
    last: () => (last && last.after === model.project ? last : null),
    /** Says the last gesture again with another number; « ×4 » after a copy makes four of them. */
    correct(text: string): string | null {
      const l = gestures.last();
      if (!l) return 'Rien à corriger.';
      const times = /^\s*(?:[x×*]\s*(\d+)|(\d+)\s*[x×*])\s*$/i.exec(text);
      if (times && l.copy && ['free', 'x', 'y'].includes(l.op.kind)) {
        const n = Number(times[1] ?? times[2]);
        if (!(n >= 1 && n <= 50)) return 'De 1 à 50 copies.';
        const one = l.op.apply(l.value, false)!;
        const id = idsOf(l.ctx.pick)[0];
        const [p, q] = [l.ctx.blocks.find((b) => b.id === id)!.outline[0], one.blocks.find((b) => b.id === id)!.outline[0]];
        const made = array(l.ctx.blocks, idsOf(l.ctx.pick), q[0] - p[0], q[1] - p[1], n);
        const back = swap(made.blocks, l);
        if (back) return back;
        model.select({ block: made.ids[0], also: made.ids.slice(1) });
        last = { ...l, after: model.project, sel: picked() };
        return null;
      }
      const value = l.op.parse(text);
      if (typeof value === 'string') return value;
      // The direction shown by the hand is kept, unless a sign is typed.
      const lone = ['x', 'y', 'z', 'turn', 'push', 'bend', 'ca', 'cb'].includes(l.op.kind);
      const signed = /^\s*[-+−–]/.test(text);
      const shown = signed ? null : l.shown;
      if (lone && shown && shown.v < 0) value.v = -value.v;
      // The proportions were kept, and still are.
      if (l.op.kind === 'sx' || l.op.kind === 'sy') value.w = l.value.w;
      // One length after a free move: along the way that was shown.
      const far = l.shown ? Math.hypot(l.shown.v, l.shown.w) : 0;
      if ((l.op.kind === 'free' || l.op.kind === 'corner') && l.shown && !text.includes(';') && far > 0.001) [value.v, value.w] = [(value.v * l.shown.v) / far, (value.v * l.shown.w) / far];
      const got = l.op.apply(value, l.copy);
      if (!got) return 'Impossible : la forme se croiserait, ou un mur ferait moins de 0,50 m.';
      const back = swap(got.blocks, l);
      if (back) return back;
      model.select(got.pick);
      last = { ...l, value, shown: l.op.kind === 'free' || l.op.kind === 'corner' ? l.shown : shown, after: model.project, sel: picked() };
      return null;
    },
    forget() { last = null; },
    dispose() { gestures.end(); unhear(); },
  };
  return gestures;
}
