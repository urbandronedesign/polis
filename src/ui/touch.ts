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
const TABLE = 'polis.table';
/** « Cet écran est une table tactile » (Réglages): some frames present themselves to Windows as a mouse. */
export function tableScreen(): boolean {
  try { return localStorage.getItem(TABLE) === '1'; } catch { return false; }
}
/** Takes effect at once. */
export function setTableScreen(on: boolean): void {
  try { if (on) localStorage.setItem(TABLE, '1'); else localStorage.removeItem(TABLE); } catch { /* no storage: stays off */ }
  mode?.(on);
}
const LARGE = 'polis.large';
/** « Toujours de grands boutons » (Réglages): the mouse no longer takes them back. Nothing else changes for the mouse. */
export function largeTargets(): boolean {
  try { return localStorage.getItem(LARGE) === '1'; } catch { return false; }
}
export function setLargeTargets(on: boolean): void {
  try { if (on) localStorage.setItem(LARGE, '1'); else localStorage.removeItem(LARGE); } catch { /* no storage: stays off */ }
  mode?.(fingers);
}
/** A screen that takes fingers is plugged in: only then are its settings shown. */
export const canTouch = (): boolean => navigator.maxTouchPoints > 0;
/** Fingers are the main way in: no mouse. */
const mainlyTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
let mode: ((touch: boolean) => void) | null = null;
/** A click that may come from a finger: a pen too, since frames can say "pen"; the mouse only on a table. The keyboard says nothing. */
export const byFinger = (e: Event): boolean => {
  const t = (e as PointerEvent).pointerType;
  return t === 'touch' || t === 'pen' || (t === 'mouse' && tableScreen());
};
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

/** Still this long, a contact is a palm, a sleeve or a cup. */
const REST_MS = 2000;
const contacts = new Map<number, { at: At; since: number }>();
/** Lies on the glass without moving. */
export const rests = (id: number): boolean => performance.now() - (contacts.get(id)?.since ?? Infinity) >= REST_MS;
/** Every other contact only rests. */
const alone = (id: number): boolean => contacts.size > 1 && [...contacts.keys()].every((k) => k === id || rests(k));

/** One press that stays in place: a click of the mouse, or one finger alone. Two fingers are for the view. */
export function createPress() {
  let from: { id: number; at: At } | null = null;
  return {
    down(e: Press, wanted = true): void {
      from = wanted && e.button === 0 && (e.isPrimary || alone(e.pointerId)) ? { id: e.pointerId, at: [e.clientX, e.clientY] } : null;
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

/**
 * May the page make the click the browser lost? Not on a link or a field, which need the person's own click, nor on the
 * card that confirms a rule: there a lost tap is only made again.
 */
export function mayRescue(on: HTMLElement): boolean {
  if (on.closest('.dl-card')) return false;
  if (!on.matches('label')) return on.matches('button, summary');
  const field = (on as HTMLLabelElement).control as HTMLInputElement | null;
  return !!field && !field.disabled && field.matches('[type="checkbox"], [type="radio"]');
}
/** A click made here reaches even a disabled button, unlike the browser's own: such a button must be left alone. */
export const takesTap = (on: Pick<Element, 'matches' | 'isConnected'>): boolean => on.isConnected && !on.matches(':disabled');

// --- the page ----------------------------------------------------------------

const KEPT = 'polis.input';
const HOLD_MS = 600;
/** So soon after several fingers have lifted, Chromium may give no click to a tap. */
const AFTER_MS = 200;
/** Its click comes well before this when it comes at all; later than LATE_MS it belongs to another tap. */
const CLICK_MS = 80;
const LATE_MS = 700;
let fingers = false;
const TYPED = 'textarea, input:not([type]), input:is([type=text], [type=number], [type=search], [type=password], [type=url], [type=email], [type=tel])';
/** What the keyboard takes at the bottom of the page. A small floating one takes nothing: it can be moved. Never more than two thirds. */
export function keyboardRoom(r: { top: number; bottom: number; width: number }, wide: number, high: number): number {
  const kb = r.width > wide * 0.6 && r.bottom > high - 60 ? Math.min(Math.round(high - r.top), Math.round(high * 0.65)) : 0;
  return kb < 80 ? 0 : kb;
}
/**
 * Windows' touch keyboard. It covers the bottom of the page: `--kb` is the height it takes, the screens end above it and
 * the field in use is brought back into sight. It opens for a field that is touched, never for one the page itself chose.
 */
function watchKeyboard(): void {
  const root = document.documentElement;
  const room = (r: { top: number; bottom: number; width: number }) => {
    const kb = keyboardRoom(r, innerWidth, innerHeight);
    if (!kb) { root.style.removeProperty('--kb'); delete root.dataset.kb; }
    else { root.style.setProperty('--kb', `${kb}px`); root.dataset.kb = ''; }
    window.dispatchEvent(new Event('resize'));
    const field = document.activeElement;
    if (kb && field?.matches(TYPED)) requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
  };
  const own = (navigator as { virtualKeyboard?: EventTarget & { overlaysContent: boolean; boundingRect: DOMRect } }).virtualKeyboard;
  if (own) {
    own.overlaysContent = true;
    own.addEventListener('geometrychange', () => room(own.boundingRect));
  } else window.visualViewport?.addEventListener('resize', () => { const v = visualViewport!; if (v.scale === 1) room({ top: v.height, bottom: innerHeight, width: innerWidth }); });

  let touched: Element | null = null;
  const quiet = new WeakMap<Element, string | null>();
  const speak = (f: Element) => {
    if (!quiet.has(f)) return;
    const was = quiet.get(f)!;
    quiet.delete(f);
    if (was === null) f.removeAttribute('inputmode');
    else f.setAttribute('inputmode', was);
  };
  window.addEventListener('pointerdown', (e) => {
    const on = e.target as Element;
    touched = on.closest?.('label')?.control ?? on;
    speak(touched);
  }, true);
  window.addEventListener('focusin', (e) => {
    const f = e.target as Element;
    if (!fingers || f === touched || !f.matches?.(TYPED) || f.getAttribute('inputmode') === 'none') return;
    quiet.set(f, f.getAttribute('inputmode'));
    f.setAttribute('inputmode', 'none');
  }, true);
  window.addEventListener('focusout', (e) => speak(e.target as Element), true);
}

/** The last press came from a finger: hints then speak of fingers. */
export const usesFingers = (): boolean => fingers;

/** What scrolls around a node, or null. */
function scroller(of: Element | null): Element | null {
  for (let n = of?.parentElement ?? null; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  return null;
}
/** Changes the page while `at` keeps its place on the screen, as far as its panel can scroll. */
function holding(at: Element | null, change: () => void): void {
  const top = at?.getBoundingClientRect().top ?? 0;
  change();
  const box = scroller(at); // it may scroll only now
  if (box && at?.isConnected) box.scrollTop += at.getBoundingClientRect().top - top;
}

/**
 * `data-input="touch"` on the page makes targets larger (touch.css). It is there from the start where fingers are
 * the main way in; elsewhere it changes only once every finger has lifted, so that nothing moves under one, and the
 * mouse takes it back.
 */
export function watchInput(): void {
  const root = document.documentElement;
  const set = (touch: boolean, at: Element | null = null) => {
    fingers = touch;
    const large = touch || largeTargets();
    if (large !== (root.dataset.input === 'touch')) holding(at, () => {
      if (large) root.dataset.input = 'touch';
      else delete root.dataset.input;
    });
    try {
      if (touch) localStorage.setItem(KEPT, 'touch');
      else localStorage.removeItem(KEPT);
    } catch { /* this time only */ }
  };
  mode = set;
  let before = false;
  try { before = !!localStorage.getItem(KEPT); } catch { /* no storage: found at the first touch */ }
  set(before || tableScreen() || mainlyTouch());
  let turn = 0;
  window.addEventListener('pointerup', (e) => {
    const touch = isTouch(e) || tableScreen();
    if (touch === fingers || (!touch && e.pointerType !== 'mouse')) return;
    const at = e.target as Element;
    const change = () => {
      // Another finger is at work: later. A palm that rests is not waited for.
      if ([...contacts.keys()].some((id) => !rests(id))) turn = window.setTimeout(change, 60);
      else set(touch || tableScreen(), at); // the press may just have ticked the setting
    };
    clearTimeout(turn);
    turn = window.setTimeout(change, 60);
  }, true);
  watchKeyboard();

  // A palm that rests takes the place of a finger: say so, since it is easily forgotten.
  const palm = document.createElement('div');
  palm.className = 'touch-palm';
  palm.setAttribute('role', 'status');
  palm.hidden = true;
  document.body.append(palm);
  let look = 0;
  const watch = () => {
    window.clearTimeout(look);
    const now = performance.now();
    const waits = [...contacts.values()].map((c) => c.since + REST_MS - now);
    const on = waits.some((w) => w <= 0);
    if (on === palm.hidden) {
      palm.hidden = !on;
      palm.textContent = on ? 'Une main est posée sur l’écran. Levez-la pour annuler ou effacer.' : '';
    }
    const next = waits.filter((w) => w > 0);
    if (next.length) look = window.setTimeout(watch, Math.min(...next) + 20);
  };
  window.addEventListener('pointerdown', (e) => {
    if (!isTouch(e)) return;
    contacts.set(e.pointerId, { at: [e.clientX, e.clientY], since: performance.now() });
    watch();
  }, true);
  window.addEventListener('pointermove', (e) => {
    const c = contacts.get(e.pointerId);
    if (!c || Math.hypot(e.clientX - c.at[0], e.clientY - c.at[1]) <= SLOP) return;
    contacts.set(e.pointerId, { at: [e.clientX, e.clientY], since: performance.now() });
    if (!palm.hidden) watch();
  }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => { if (contacts.delete(e.pointerId)) watch(); }, true);

  // While one contact rests anywhere (a palm, a cup), Chromium gives no click to another finger: every button
  // would look dead. This click says it comes from a finger, so deliberate.ts still asks for the slide.
  const clicked = (on: HTMLElement, e: PointerEvent) => on.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, pointerType: 'touch', pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }));
  const others = new Map<number, { on: HTMLElement; at: At; t: number }>();
  window.addEventListener('pointerdown', (e) => {
    const on = isTouch(e) && !e.isPrimary ? (e.target as Element).closest?.<HTMLElement>('button, summary, label, a[href]') : null;
    if (on) others.set(e.pointerId, { on, at: [e.clientX, e.clientY], t: e.timeStamp });
  }, true);
  window.addEventListener('pointercancel', (e) => others.delete(e.pointerId), true);
  window.addEventListener('pointerup', (e) => {
    const p = others.get(e.pointerId);
    others.delete(e.pointerId);
    if (!p || !takesTap(p.on) || e.timeStamp - p.t > HOLD_MS || Math.hypot(e.clientX - p.at[0], e.clientY - p.at[1]) > SLOP) return;
    clicked(p.on, e);
  }, true);

  // Two fingers have just turned the view and lifted: the browser can take the next tap for a part of that gesture and
  // give no click. The page waits for it a moment, then clicks once itself. A gesture that scrolled a panel is left
  // alone: the browser then keeps the tap that stops the slide, on purpose.
  let several = false;
  let apart = -Infinity;
  let first: { id: number; on: HTMLElement; at: At; t: number } | null = null;
  let waiting: { on: HTMLElement; timer: number } | null = null;
  let given: { on: HTMLElement; t: number } | null = null;
  window.addEventListener('pointerdown', (e) => {
    if (!isTouch(e)) return;
    first = given = null;
    if (contacts.size > 1) { several = true; return; }
    if (!e.isPrimary || e.timeStamp - apart > AFTER_MS) return;
    const on = (e.target as Element).closest?.<HTMLElement>('button, summary, label, a[href]');
    if (on && mayRescue(on)) first = { id: e.pointerId, on, at: [e.clientX, e.clientY], t: e.timeStamp };
  }, true);
  window.addEventListener('pointercancel', (e) => {
    if (!isTouch(e)) return;
    several = false;
    apart = -Infinity;
    first = null;
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (!isTouch(e)) return;
    if (several) {
      apart = e.timeStamp;
      several = contacts.size > 0;
    }
    const p = first;
    if (!p || p.id !== e.pointerId) return;
    first = null;
    if (e.timeStamp - p.t > HOLD_MS || Math.hypot(e.clientX - p.at[0], e.clientY - p.at[1]) > SLOP) return;
    clearTimeout(waiting?.timer);
    waiting = { on: p.on, timer: window.setTimeout(() => {
      waiting = null;
      if (!takesTap(p.on) || !mayRescue(p.on)) return;
      clicked(p.on, e);
      // Only now: a label has just clicked its own box, and that click is a good one.
      given = { on: p.on, t: performance.now() };
    }, CLICK_MS) };
  }, true);
  window.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    if (waiting?.on.contains(e.target as Node)) {
      clearTimeout(waiting.timer);
      waiting = null;
    } else if (given && byFinger(e) && performance.now() - given.t < LATE_MS && given.on.contains(e.target as Node)) {
      // The browser's click came after all: never twice.
      given = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  // Seen at once under the finger (touch.css), before anything starts working.
  const held = new Map<number, Element>();
  window.addEventListener('pointerdown', (e) => {
    const on = isTouch(e) ? (e.target as Element).closest?.('button, summary') : null;
    if (!on) return;
    held.set(e.pointerId, on);
    on.setAttribute('data-pressed', '');
  }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => { held.get(e.pointerId)?.removeAttribute('data-pressed'); held.delete(e.pointerId); }, true);

  // A finger or a sleeve that stays opens the browser's own menu: only useful in a field (Coller) or on chosen words (Copier).
  window.addEventListener('contextmenu', (e) => {
    const on = e.target as Element;
    if (byFinger(e) && !on.closest?.('input, textarea') && !String(getSelection() ?? '')) e.preventDefault();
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
