import { describe, expect, it } from 'vitest';
import { createPress, keyboardRoom, leapt } from './touch';

describe('the touch keyboard of Windows', () => {
  it('takes its height when it is docked at the bottom', () => {
    expect(keyboardRoom({ top: 438, bottom: 768, width: 1366 }, 1366, 768)).toBe(330);
  });
  it('takes nothing when it floats, is closed, or is only a bar', () => {
    expect(keyboardRoom({ top: 300, bottom: 600, width: 500 }, 1366, 768)).toBe(0);
    expect(keyboardRoom({ top: 0, bottom: 0, width: 0 }, 1366, 768)).toBe(0);
    expect(keyboardRoom({ top: 720, bottom: 768, width: 1366 }, 1366, 768)).toBe(0);
  });
  it('never leaves less than a third of the screen', () => {
    expect(keyboardRoom({ top: 50, bottom: 1000, width: 1366 }, 1366, 1000)).toBe(650);
  });
});

describe('a finger', () => {
  const at = (x: number, y: number, more = {}) => ({ pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, ...more });
  it('clicks when it stays within 10 pixels, not when it slides', () => {
    const p = createPress();
    p.down(at(100, 100));
    expect(p.up(at(107, 104))).toBe(true);
    p.down(at(100, 100));
    expect(p.up(at(112, 100))).toBe(false);
  });
  it('that lands beside another does not click', () => {
    const p = createPress();
    p.down(at(100, 100, { pointerId: 2, isPrimary: false }));
    expect(p.up(at(100, 100, { pointerId: 2, isPrimary: false }))).toBe(false);
  });
  it('that jumps across the table is two fingers', () => {
    expect(leapt([0, 0], [[60, 0], [170, 0]])).toBe(false);
    expect(leapt([0, 0], [[60, 0], [200, 0]])).toBe(true);
  });
});
