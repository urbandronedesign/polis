/**
 * What a finger needs and a mouse does not. Sizes are in CSS pixels: on an 85-inch table at 150 %,
 * one is 0.735 mm. Nothing here changes what a mouse or a keyboard does.
 */

type At = [number, number];
type Press = Pick<PointerEvent, 'pointerType' | 'pointerId' | 'isPrimary' | 'button' | 'clientX' | 'clientY'>;

/** A finger that stays within this has not moved. */
const SLOP = 10;
/** Between two readings of the glass no finger goes this far: two contacts were taken for one another. */
export const LEAP = 120;

export const isTouch = (e: { pointerType?: string }): boolean => e.pointerType === 'touch';
/** A click made by a finger; a mouse says "mouse", the keyboard and the code say nothing. */
export const byFinger = (e: Event): boolean => (e as PointerEvent).pointerType === 'touch';
/** How far a press may move and still be a click: 4 px for a mouse, as before. */
export const slop = (e: { pointerType?: string }): number => (isTouch(e) ? SLOP : 4);

/** Every reading since the last event: a slow image must not make an honest finger look like a leap. */
export function path(e: PointerEvent): At[] {
  const all = e.getCoalescedEvents?.() ?? [];
  return (all.length ? all : [e]).map((c) => [c.clientX, c.clientY]);
}
/** Distance alone decides, however long the finger had been still. */
export function leapt(from: At, readings: At[]): boolean {
  let last = from;
  for (const p of readings) {
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > LEAP) return true;
    last = p;
  }
  return false;
}

/** One press that stays in place: a click of the mouse, or one finger alone. Two fingers are for the view. */
export function createPress() {
  let from: { id: number; at: At } | null = null;
  return {
    down(e: Press, wanted = true): void {
      from = wanted && e.button === 0 && e.isPrimary ? { id: e.pointerId, at: [e.clientX, e.clientY] } : null;
    },
    /** Was it a click? Asked once, when it lifts. */
    up(e: Press): boolean {
      const f = from;
      if (!f || f.id !== e.pointerId) return false;
      from = null;
      return Math.hypot(e.clientX - f.at[0], e.clientY - f.at[1]) < slop(e);
    },
  };
}

// --- the page ----------------------------------------------------------------

const KEPT = 'polis.input';
const HOLD_MS = 600;
let fingers = false;
/** The last press came from a finger: hints then speak of fingers. */
export const usesFingers = (): boolean => fingers;

/**
 * `data-input="touch"` on the page makes targets larger (touch.css). It changes only once the press is
 * over, so that nothing moves under a finger; the mouse takes it back.
 */
export function watchInput(): void {
  const root = document.documentElement;
  const set = (touch: boolean) => {
    fingers = touch;
    if (touch) root.dataset.input = 'touch';
    else delete root.dataset.input;
    try {
      if (touch) localStorage.setItem(KEPT, 'touch');
      else localStorage.removeItem(KEPT);
    } catch { /* this time only */ }
  };
  try { if (localStorage.getItem(KEPT)) set(true); } catch { /* no storage: found at the first touch */ }
  window.addEventListener('pointerup', (e) => {
    const touch = isTouch(e);
    if (touch !== fingers && (touch || e.pointerType === 'mouse')) window.setTimeout(() => set(touch), 60);
  }, true);

  // While one contact rests anywhere (a palm, a cup), Chromium gives no click to another finger: every button
  // would look dead. This click says it comes from a finger, so deliberate.ts still asks for the slide.
  const others = new Map<number, { on: HTMLElement; at: At; t: number }>();
  window.addEventListener('pointerdown', (e) => {
    const on = isTouch(e) && !e.isPrimary ? (e.target as Element).closest?.<HTMLElement>('button, summary, label, a[href]') : null;
    if (on) others.set(e.pointerId, { on, at: [e.clientX, e.clientY], t: e.timeStamp });
  }, true);
  window.addEventListener('pointercancel', (e) => others.delete(e.pointerId), true);
  window.addEventListener('pointerup', (e) => {
    const p = others.get(e.pointerId);
    others.delete(e.pointerId);
    if (!p?.on.isConnected || e.timeStamp - p.t > HOLD_MS || Math.hypot(e.clientX - p.at[0], e.clientY - p.at[1]) > SLOP) return;
    p.on.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, pointerType: 'touch', pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }));
  }, true);

  // A long press reads what a mouse reads by resting on a button.
  const note = document.createElement('div');
  note.className = 'touch-note';
  note.setAttribute('role', 'status');
  note.hidden = true;
  document.body.append(note);
  let timer = 0;
  let at: At = [0, 0];
  let swallow = false;
  const stop = () => clearTimeout(timer);
  window.addEventListener('pointerdown', (e) => {
    stop();
    note.hidden = true;
    swallow = false;
    const of = isTouch(e) && e.isPrimary ? (e.target as Element).closest?.<HTMLElement>('[title]') : null;
    if (!of?.title) return;
    at = [e.clientX, e.clientY];
    timer = window.setTimeout(() => {
      note.textContent = of.title;
      note.hidden = false;
      swallow = true;
      const [w, h] = [note.offsetWidth, note.offsetHeight];
      note.style.left = `${Math.max(8, Math.min(at[0] - w / 2, innerWidth - w - 8))}px`;
      note.style.top = `${at[1] - h - 40 > 8 ? at[1] - h - 40 : at[1] + 40}px`;
    }, HOLD_MS);
  }, true);
  window.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - at[0], e.clientY - at[1]) > SLOP) stop(); }, true);
  window.addEventListener('pointercancel', stop, true);
  window.addEventListener('pointerup', stop, true);
  window.addEventListener('click', (e) => {
    if (!swallow || !byFinger(e)) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}
