/**
 * Actions a sleeve or a cup must never do: keeping a PLU rule, accepting a change, sending data out,
 * erasing. On an infrared table everything near the glass is a touch, and a resting object is a perfect
 * long press. So a finger opens a small card, slides a knob slowly to either end, lifts, then touches
 * « Confirmer » somewhere else. Who cannot slide has three separate taps instead.
 * The mouse and the keyboard act at once, as before.
 */

import { el } from './dom';
import { byFinger, path } from './touch';

export const RULES = {
  /** Time the knob must spend moving: a sweep of the arm takes 0.1 to 0.3 s. */
  slowMs: 600,
  /** Between two readings the knob cannot go further. */
  step: 60,
  /** Sideways drift allowed. */
  drift: 80,
  /** A contact lost this briefly, and found again this near, is the same finger. */
  lostMs: 250,
  near: 27,
  /** Then « Confirmer » works for this long. */
  openMs: 5000,
  /** A tap is short; what rests is not a tap. */
  tapMs: 1200,
};

export type SlideState = 'idle' | 'going' | 'done' | 'fast' | 'broken';

/** The knob alone, without the page. `half` is the way to go, on either side. */
export function createSlide(half: number) {
  let from: [number, number] = [0, 0];
  let last: [number, number] = [0, 0];
  let far = 0; // furthest point reached
  let farAt = 0;
  let moving = 0;
  let lostAt = -Infinity;
  let offset = 0;
  let state: SlideState = 'idle';
  const end = (s: SlideState) => { state = s; if (s !== 'done') offset = 0; return s; };
  return {
    get offset() { return offset; },
    get state() { return state; },
    down(x: number, y: number, t: number): void {
      if (state === 'going' && t - lostAt <= RULES.lostMs && Math.hypot(x - last[0], y - last[1]) <= RULES.near) {
        from = [from[0] + x - last[0], from[1] + y - last[1]];
        farAt = t;
      } else {
        from = [x, y];
        far = moving = offset = 0;
        farAt = t;
      }
      last = [x, y];
      lostAt = -Infinity;
      state = 'going';
    },
    move(x: number, y: number, t: number): SlideState {
      if (state !== 'going') return state;
      if (Math.hypot(x - last[0], y - last[1]) > RULES.step || Math.abs(y - from[1]) > RULES.drift) return end('broken');
      last = [x, y];
      offset = Math.max(-half, Math.min(half, x - from[0]));
      const now = Math.abs(offset);
      // Only progress counts: a finger, or a cup, that trembles in place gains no time.
      if (now >= far + 1) {
        moving += Math.min(100, t - farAt);
        far = now;
        farAt = t;
      }
      return now < half ? state : end(moving >= RULES.slowMs ? 'done' : 'fast');
    },
    /** Lifted, or lost: the caller waits `lostMs`, then calls `drop`. */
    up(t: number): void { if (state === 'going') lostAt = t; },
    drop(): void { if (state === 'going') end('idle'); },
    reset(): void { end('idle'); },
  };
}

const SAY = 'Faites glisser le rond jusqu’à un bout, lentement. Puis levez le doigt et touchez « Confirmer ».';

/**
 * Makes `button` do `act` : at once for the mouse and the keyboard, after a slide and a tap for a finger.
 * `what` is read again on the card. `act` is told whether a finger did it.
 */
export function deliberate(button: HTMLButtonElement, what: string, act: (finger: boolean) => void): HTMLButtonElement {
  let open: { close(): void } | null = null;
  /** The card was opened in the « Table » layout: leaving the layout does not give the mouse its shortcut back. */
  let atTable = false;
  button.addEventListener('click', (e) => {
    // In the table layout the slide is asked of every pointer.
    const table = document.documentElement.hasAttribute('data-table');
    if (!byFinger(e) && !table && !(open && atTable)) {
      open?.close();
      return act(false);
    }
    if (!open) atTable = table;
    open ??= openCard(button, what, () => { open = null; }, () => act(true));
  });
  return button;
}

function openCard(button: HTMLButtonElement, what: string, closed: () => void, act: () => void): { close(): void } {
  let timer = 0;
  let tick = 0;
  let pressed = -Infinity;
  let turned = false;
  let laid = -Infinity;
  /** « Sans glisser » was touched, « Confirmer » opens soon. */
  let waiting = false;
  const say = el('p', { class: 'dl-say', role: 'status' }, SAY);
  const yes = el('button', { class: 'btn primary dl-yes', type: 'button', disabled: true }, 'Confirmer');
  const knob = el('span', { class: 'dl-knob', 'aria-hidden': 'true' }, '↔');
  const track = el('div', { class: 'dl-track', 'aria-hidden': 'true' }, el('span', {}, '←'), knob, el('span', {}, '→'));
  const close = () => {
    clearTimeout(timer);
    clearInterval(tick);
    window.removeEventListener('pointerdown', stray, true);
    window.removeEventListener('pointerup', gone, true);
    window.removeEventListener('pointercancel', gone, true);
    window.removeEventListener('scroll', settle, true);
    window.removeEventListener('resize', settle);
    card.remove();
    closed();
  };
  const card = el('div', { class: 'dl-card', popover: 'manual', role: 'group', 'aria-label': `À confirmer : ${what}` },
    el('p', { class: 'dl-what' }, what),
    el('div', { class: 'dl-top' }, yes),
    track, say,
    el('div', { class: 'dl-row' },
      // Three taps in three places, 0.6 s apart at least, for who cannot slide.
      el('button', { class: 'btn', type: 'button', onpointerdown: (e) => { laid = (e as PointerEvent).timeStamp; }, onclick: (e) => {
        if (byFinger(e) && !(e.timeStamp - laid < RULES.tapMs)) return;
        shut('Attendez…');
        waiting = true;
        timer = window.setTimeout(ready, RULES.slowMs);
      } }, 'Sans glisser'),
      el('button', { class: 'btn', type: 'button', onclick: close }, 'Annuler')));
  // Over the page, since a panel is too narrow for a slow slide; still inside it, so it goes when the panel is redrawn.
  // Under the button, else on its right, else on its left; over it only without room anywhere else:
  // what is being confirmed, such as a rule's quote, is read just above.
  const row = button.closest('.actions') ?? button;
  row.after(card);
  const settle = () => {
    if (!card.isConnected) return close();
    // On the far side of the table the card is turned: it is placed as that reader sees the screen, then mirrored.
    const root = document.documentElement;
    turned = root.hasAttribute('data-table') && root.dataset.panel === 'far' && !!row.closest('.dock, .vw-panel');
    card.classList.toggle('dl-turned', turned);
    const seen = (r: DOMRect) => (turned ? { left: innerWidth - r.right, right: innerWidth - r.left, top: innerHeight - r.bottom, bottom: innerHeight - r.top } : r);
    const b = seen(button.getBoundingClientRect());
    const at = seen(row.getBoundingClientRect());
    const right = Math.max(...[...row.querySelectorAll('button')].map((x) => seen(x.getBoundingClientRect()).right), b.right);
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    // The advisory sentence at the foot of the panel stays in sight.
    const legal = row.closest('.dock')?.querySelector('.dock-legal')?.getBoundingClientRect().top ?? innerHeight;
    const foot = legal > b.bottom ? Math.min(innerHeight, legal) : innerHeight;
    const below = b.bottom + 8 + h <= foot;
    const after = !below && right + 12 + w <= innerWidth;
    const before = !below && !after && at.left - 20 - w >= 8;
    const x = after ? right + 12 : before ? at.left - 20 - w : b.left;
    const y = below ? b.bottom + 8 : after || before ? foot - h - 8 : b.top - h - 8;
    const left = Math.max(8, Math.min(innerWidth - w - 8, x));
    const top = Math.max(8, y);
    card.style.left = `${turned ? innerWidth - left - w : left}px`;
    card.style.top = `${turned ? innerHeight - top - h : top}px`;
  };
  /** One contact anywhere else, before « Confirmer »: this is a sleeve, or someone else. */
  const stray = (e: PointerEvent) => {
    if ((waiting || !yes.disabled) && !yes.contains(e.target as Node)) shut('Autre contact sur l’écran. Recommencez.');
  };
  window.addEventListener('pointerdown', stray, true);
  /** Contacts now on the card. Several are a palm or a sleeve: the slide is for one finger. */
  const inside = new Set<number>();
  const gone = (e: PointerEvent) => { inside.delete(e.pointerId); };
  card.addEventListener('pointerdown', (e) => {
    inside.add(e.pointerId);
    if (inside.size < 2) return;
    finger = null;
    shut('Plusieurs contacts. Levez tout et recommencez.');
  }, true);
  window.addEventListener('pointerup', gone, true);
  window.addEventListener('pointercancel', gone, true);
  card.showPopover();
  settle();
  window.addEventListener('scroll', settle, true);
  window.addEventListener('resize', settle);

  /** Back to the start: « Confirmer » does nothing. */
  function shut(text = SAY): void {
    clearTimeout(timer);
    clearInterval(tick);
    waiting = false;
    yes.disabled = true;
    yes.textContent = 'Confirmer';
    slide?.reset();
    place();
    say.textContent = text;
  }
  function ready(): void {
    clearTimeout(timer);
    clearInterval(tick);
    let left = RULES.openMs / 1000;
    waiting = false;
    yes.disabled = false;
    yes.textContent = `Confirmer (${left})`;
    say.textContent = 'Touchez maintenant « Confirmer ».';
    tick = window.setInterval(() => { left -= 1; if (left > 0) yes.textContent = `Confirmer (${left})`; }, 1000);
    timer = window.setTimeout(() => shut('Temps écoulé. Recommencez si vous voulez confirmer.'), RULES.openMs);
  }
  yes.addEventListener('pointerdown', (e) => { pressed = e.timeStamp; });
  yes.addEventListener('click', (e) => {
    // A click made by the page passes through a disabled button.
    if (yes.disabled) return;
    // Something laid on the button, then taken away, is no tap.
    if (byFinger(e) && !(e.timeStamp - pressed < RULES.tapMs)) return;
    close();
    act();
  });

  let slide: ReturnType<typeof createSlide> | null = null;
  let finger: number | null = null;
  const place = () => { knob.style.transform = `translateX(${(turned ? -1 : 1) * (slide?.offset ?? 0)}px)`; };
  track.addEventListener('pointerdown', (e) => {
    if (inside.size > 1 || finger !== null || !yes.disabled || e.button !== 0) return;
    const k = knob.getBoundingClientRect();
    if (Math.abs(e.clientX - (k.left + k.right) / 2) > 36) return;
    clearTimeout(timer);
    slide ??= createSlide((track.clientWidth - knob.offsetWidth) / 2 - 4);
    slide.down(e.clientX, e.clientY, e.timeStamp);
    finger = e.pointerId;
    track.setPointerCapture(e.pointerId);
  });
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger || !slide) return;
    const all = path(e);
    all.forEach(([x, y], i) => slide!.move(x, y, i === all.length - 1 ? e.timeStamp : (e.getCoalescedEvents()[i]?.timeStamp ?? e.timeStamp)));
    place();
    if (slide.state === 'fast') say.textContent = 'Trop rapide. Recommencez plus lentement.';
    if (slide.state === 'broken') say.textContent = 'Le doigt a quitté la piste. Recommencez.';
    if (slide.state === 'done') say.textContent = 'Levez le doigt.';
  });
  const lift = (e: PointerEvent) => {
    if (e.pointerId !== finger || !slide) return;
    finger = null;
    if (slide.state === 'done') return ready();
    slide.up(e.timeStamp);
    timer = window.setTimeout(() => { slide!.drop(); place(); }, RULES.lostMs);
  };
  track.addEventListener('pointerup', lift);
  track.addEventListener('pointercancel', lift);
  return { close };
}
