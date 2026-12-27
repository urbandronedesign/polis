import { expect, it } from 'vitest';
import { createQuality, STEPS } from './quality';

const feed = (q: ReturnType<typeof createQuality>, ms: number, n: number) => { let c = 0; for (let i = 0; i < n; i++) if (q.time(ms)) c++; return c; };

it('goes down when the card is late, and stops at the lightest', () => {
  const q = createQuality('auto');
  feed(q, 90, 200);
  expect(q.step).toBe(STEPS.length - 1);
});
it('goes up when there is time, but not just after going down', () => {
  const q = createQuality('auto');
  feed(q, 40, 5);
  const low = q.step;
  feed(q, 5, 20);
  expect(q.step).toBe(low);
  feed(q, 5, 400);
  expect(q.step).toBe(0);
});
it('leaves a chosen level alone', () => {
  const q = createQuality('leger');
  expect(feed(q, 500, 50)).toBe(0);
  expect(q.looks().moving.splats).toBeLessThan(q.looks().still.splats);
});
