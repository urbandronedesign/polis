/** How high the assistant's panel is: dragged by its edge or moved with the arrow keys, kept from one day to the next. */

/** Height of the closed bar, as in chat-dock.css. */
const CLOSED = 72;
const HEIGHT = 'polis.chatHeight';
/** With the touch keyboard open, what is left above it. */
const clampHeight = (h: number) => {
  const free = innerHeight - (parseFloat(document.documentElement.style.getPropertyValue('--kb')) || 0);
  return Math.round(Math.max(200, Math.min(h, free * 0.7, free - 240)));
};
const STEPS: Record<string, number> = { ArrowUp: 24, ArrowDown: -24, PageUp: 120, PageDown: -120, Home: -Infinity, End: Infinity };

export function createHeight(handle: HTMLElement, o: { expanded(): boolean }) {
  let height = clampHeight(Number(localStorage.getItem(HEIGHT)) || innerHeight * 0.42);
  /** The other screens end where the bar starts: they read this height (chat-dock.css). */
  function place(): void {
    height = clampHeight(height);
    document.documentElement.style.setProperty('--chat-h', `calc(${o.expanded() ? height : CLOSED}px + var(--kb, 0px))`); // --kb: the touch keyboard (touch.ts)
    handle.setAttribute('aria-valuemax', String(clampHeight(Infinity)));
    handle.setAttribute('aria-valuenow', String(height));
    handle.setAttribute('aria-valuetext', `${height} pixels`);
  }
  const keep = () => { try { localStorage.setItem(HEIGHT, String(height)); } catch { /* this time only */ } };
  handle.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    handle.focus();
    handle.setPointerCapture(e.pointerId);
    let frame = 0;
    const from = e.clientY + height;
    const move = (m: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { height = from - m.clientY; place(); });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => { handle.removeEventListener('pointermove', move); keep(); }, { once: true });
  });
  window.addEventListener('resize', place);
  /** The arrow keys on the edge; true when the key was one of them. */
  function key(name: string): boolean {
    const step = STEPS[name];
    if (step === undefined) return false;
    height = clampHeight(height + step);
    place();
    keep();
    return true;
  }
  return { place, key };
}
