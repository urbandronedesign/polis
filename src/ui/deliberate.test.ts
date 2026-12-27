import { afterEach, describe, expect, it, vi } from 'vitest';
import { RULES, createSlide } from './deliberate';
import { LEAP, byFinger, createPress, leapt, takesTap } from './touch';

/** A straight slide of `far` px in `ms`, one reading every 8 ms. */
function run(far: number, ms: number, o: { drift?: number; pauseFirst?: number } = {}) {
  const s = createSlide(140);
  let t = 1000;
  s.down(0, 0, t);
  // A cup, or a still finger, trembles.
  for (let i = 0; i < (o.pauseFirst ?? 0) / 8; i++) s.move(i % 2, 0, (t += 8));
  const n = Math.round(ms / 8);
  for (let i = 1; i <= n; i++) s.move((far * i) / n, ((o.drift ?? 0) * i) / n, (t += 8));
  return s;
}

describe('the slow slide', () => {
  it('is done after a slow slide, on either side, even drifting', () => {
    expect(run(145, 900).state).toBe('done');
    expect(run(-145, 900).state).toBe('done');
    expect(run(145, 900, { drift: 40 }).state).toBe('done');
  });
  it('refuses the sweep of a sleeve, even after resting there', () => {
    expect(run(240, 160).state).not.toBe('done');
    expect(run(240, 50).state).not.toBe('done');
    expect(run(240, 160, { pauseFirst: 3000 }).state).not.toBe('done');
    expect(run(145, 400).state).toBe('fast');
  });
  it('refuses a cup left on it, a slide cut short and a contact that leaps', () => {
    expect(run(0, 5000, { pauseFirst: 2000 }).state).toBe('going');
    expect(run(100, 900).state).toBe('going');
    const s = createSlide(140);
    s.down(0, 0, 0);
    expect(s.move(140, 0, 5000)).toBe('broken');
    expect(run(145, 900, { drift: 120 }).state).toBe('broken');
  });
  it('survives a contact lost for a moment, not one that comes back late or elsewhere', () => {
    const half = (gap: number, off: number) => {
      const s = createSlide(140);
      let t = 0;
      s.down(0, 0, t);
      for (let i = 1; i <= 50; i++) s.move(i * 1.5, 0, (t += 8));
      s.up(t);
      s.down(75 + off, 0, (t += gap));
      for (let i = 1; i <= 50; i++) s.move(75 + off + i * 1.5, 0, (t += 8));
      return s.state;
    };
    expect(half(50, 10)).toBe('done');
    expect(half(RULES.lostMs + 50, 10)).toBe('going');
    expect(half(50, 60)).toBe('going');
  });
});

describe('fingers', () => {
  it('beside a resting palm, a tap leaves a disabled button alone', () => {
    const button = (disabled: boolean, isConnected = true) => ({ isConnected, matches: (s: string) => s === ':disabled' && disabled });
    expect(takesTap(button(false))).toBe(true);
    expect(takesTap(button(true))).toBe(false);
    expect(takesTap(button(false, false))).toBe(false);
  });
  it('a leap is a matter of distance alone', () => {
    expect(leapt([0, 0], [[LEAP + 1, 0]])).toBe(true);
    // Far, but with every reading on the way: a slow image, not a leap.
    expect(leapt([0, 0], Array.from({ length: 10 }, (_, i) => [(i + 1) * 60, 0] as [number, number]))).toBe(false);
  });
  it('a press is a click of the mouse within 4 px, or one finger alone within 10', () => {
    const e = (pointerType: string, clientX: number, over = {}) => ({ pointerType, pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 0, ...over });
    const go = (type: string, to: number, second = false) => {
      const p = createPress();
      p.down(e(type, 0));
      if (second) p.down(e(type, 50, { pointerId: 2, isPrimary: false }));
      return p.up(e(type, to));
    };
    expect([go('mouse', 3), go('mouse', 4), go('touch', 8), go('touch', 11), go('touch', 0, true)]).toEqual([true, false, true, false, false]);
  });
});

describe('who may skip the slide', () => {
  afterEach(() => vi.unstubAllGlobals());
  const says = () => ['touch', 'pen', 'mouse', ''].map((pointerType) => byFinger({ pointerType } as unknown as Event));
  it('the mouse and the keyboard; on a table screen, the keyboard alone', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(says()).toEqual([true, true, false, false]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'polis.table' ? '1' : null) });
    expect(says()).toEqual([true, true, true, false]);
  });
});
