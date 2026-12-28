/**
 * A palm or a sleeve that rests on the map. MapLibre counts it as a finger: one finger that moves the map then zooms
 * and turns it. Once another finger arrives, a contact that has not moved for two seconds is left out until it lifts
 * or really travels. Without such a contact every event passes untouched.
 */

/** Same time as `rests` in src/ui/touch.ts. */
const REST_MS = 2000;
/** A palm breathes by a few pixels; a finger that waited and then pinches goes further. */
const STILL = 12;
const TRAVEL = 32;

export interface Contact { id: number; x: number; y: number }
export interface Change { /** Left out from now on: the map is told that they lifted. */ out: number[]; /** Counted again: the map is told that they came. */ back: number[] }

/** Which contacts count. Pure: time and positions come from outside. */
export function createPalms() {
  const down = new Map<number, { x: number; y: number; since: number }>();
  const muted = new Set<number>();
  return {
    muted: (id: number): boolean => muted.has(id),
    any: (): boolean => muted.size > 0,
    start(came: Contact[], now: number): Change {
      const out = [...down].filter(([id, c]) => !muted.has(id) && now - c.since >= REST_MS).map(([id]) => id);
      for (const id of out) muted.add(id);
      for (const c of came) down.set(c.id, { x: c.x, y: c.y, since: now });
      return { out, back: [] };
    },
    move(moved: Contact[], now: number): Change {
      const back: number[] = [];
      for (const c of moved) {
        const was = down.get(c.id);
        if (!was || Math.hypot(c.x - was.x, c.y - was.y) <= (muted.has(c.id) ? TRAVEL : STILL)) continue;
        down.set(c.id, { x: c.x, y: c.y, since: now });
        if (muted.delete(c.id)) back.push(c.id);
      }
      return { out: [], back };
    },
    /** After the event has been passed on: a contact left out ends in silence. */
    end(ids: number[]): void { for (const id of ids) { down.delete(id); muted.delete(id); } },
  };
}

/** `outer` contains `inner`, the element MapLibre listens to. */
export function ignorePalms(outer: HTMLElement, inner: HTMLElement): void {
  const palms = createPalms();
  const ours = new WeakSet<Event>();
  const contact = (t: Touch): Contact => ({ id: t.identifier, x: t.clientX, y: t.clientY });

  function send(type: string, e: TouchEvent, changed: Touch[], ended: number[] = []): void {
    const left = [...e.touches].filter((t) => !palms.muted(t.identifier) && !ended.includes(t.identifier));
    const next = new TouchEvent(type, {
      bubbles: true, cancelable: true, composed: true, view: window,
      touches: left, targetTouches: left.filter((t) => inner.contains(t.target as Node)), changedTouches: changed,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    });
    ours.add(next);
    const on = e.target as Node;
    (on.isConnected ? on : inner).dispatchEvent(next);
  }

  function heard(e: TouchEvent): void {
    if (ours.has(e) || !inner.contains(e.target as Node)) return;
    const now = performance.now();
    const all = [...e.touches];
    const changed = [...e.changedTouches];
    const came = changed.map(contact);
    const { out, back } = e.type === 'touchstart' ? palms.start(came, now) : e.type === 'touchmove' ? palms.move(came, now) : { out: [], back: [] };
    if (palms.any() || back.length) {
      e.stopPropagation();
      const fresh = e.type === 'touchstart' ? came.map((c) => c.id) : [];
      const gone = all.filter((t) => out.includes(t.identifier));
      if (gone.length) send('touchend', e, gone, fresh);
      const again = all.filter((t) => back.includes(t.identifier));
      if (again.length) send('touchstart', e, again);
      const rest = changed.filter((t) => !palms.muted(t.identifier));
      if (rest.length) send(e.type, e, rest);
    }
    if (e.type === 'touchend' || e.type === 'touchcancel') palms.end(came.map((c) => c.id));
  }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) outer.addEventListener(type, heard, { capture: true, passive: true });
}
