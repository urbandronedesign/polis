import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../src/ui/desktop';
import { updateSteps, type Feed } from './updateSteps';

const setup = (over: Partial<Feed> = {}, where: { unpackaged?: boolean; byHand?: boolean } = {}) => {
  const shown: (UpdateState | null)[] = [];
  const share = { on: false };
  const feed = { check: vi.fn(async () => '0.3.0' as string | null), download: vi.fn(async (p: (n: number) => void) => { p(10.2); p(10.9); p(55); }), install: vi.fn(), page: vi.fn(), ...over };
  const steps = updateSteps({ feed, current: '0.2.1', unpackaged: false, byHand: false, sharing: () => share.on, show: (s) => { shown.push(s); }, ...where });
  return { steps, feed, shown, share, last: () => shown.at(-1) };
};
const refuse = async () => { throw new Error('offline'); };

describe('an update', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  afterEach(() => { vi.clearAllMocks(); });

  it('is silent at launch when there is nothing, or no internet', async () => {
    for (const check of [async () => null, refuse]) {
      const { steps, shown } = setup({ check });
      await steps.quietly();
      expect(shown.every((s) => s === null)).toBe(true);
    }
  });
  it('always answers the person who asked', async () => {
    const none = setup({ check: async () => null });
    await none.steps.ask();
    expect(none.last()).toEqual({ step: 'none', current: '0.2.1' });
    const off = setup({ check: refuse });
    await off.steps.ask();
    expect(off.last()).toEqual({ step: 'failed', what: 'check' });
    const dev = setup({}, { unpackaged: true });
    await dev.steps.ask();
    expect(dev.last()).toEqual({ step: 'unpackaged' });
    expect(dev.feed.check).not.toHaveBeenCalled();
  });
  it('downloads and installs only after a yes to each', async () => {
    const { steps, feed, shown, last } = setup();
    await steps.quietly();
    expect(last()).toMatchObject({ step: 'offer', version: '0.3.0' });
    steps.restart();
    expect(feed.download).not.toHaveBeenCalled();
    expect(feed.install).not.toHaveBeenCalled();
    await steps.download();
    expect(shown.flatMap((s) => (s?.step === 'loading' ? [s.percent] : []))).toEqual([0, 10, 55]);
    expect(last()).toEqual({ step: 'ready', version: '0.3.0', sharing: false });
    expect(feed.install).not.toHaveBeenCalled();
    steps.restart();
    steps.restart();
    expect(feed.install).toHaveBeenCalledTimes(1);
  });
  it('goes on downloading when the card is put away, then says it is ready', async () => {
    let end = () => {};
    let tick = (_: number) => {};
    const { steps, last } = setup({ download: (p) => { tick = p; return new Promise((r) => { end = r; }); } });
    await steps.ask();
    const done = steps.download();
    steps.later();
    tick(40);
    expect(last()).toBeNull();
    await steps.ask(); // from the menu: the same download comes back
    expect(last()).toMatchObject({ step: 'loading', percent: 40 });
    steps.later();
    end();
    await done;
    expect(last()).toMatchObject({ step: 'ready' });
  });
  it('does not cut other computers without saying it', async () => {
    const { steps, feed, share, last } = setup();
    await steps.ask();
    await steps.download();
    share.on = true;
    steps.restart();
    expect(feed.install).not.toHaveBeenCalled();
    expect(last()).toMatchObject({ step: 'ready', sharing: true });
    steps.restart();
    expect(feed.install).toHaveBeenCalledTimes(1);
  });
  it('says a failed download or installation, and can start again', async () => {
    const { steps, last } = setup({ download: refuse });
    await steps.ask();
    await steps.download();
    expect(last()).toEqual({ step: 'failed', what: 'download' });
    await steps.ask();
    expect(last()).toMatchObject({ step: 'offer' });
    const other = setup();
    await other.steps.ask();
    other.steps.broken(new Error('x'));
    expect(other.last()).toMatchObject({ step: 'offer' });
    await other.steps.download();
    other.steps.restart();
    other.steps.broken(new Error('x'));
    expect(other.last()).toEqual({ step: 'failed', what: 'install' });
  });
  it('only opens the page on a Mac', async () => {
    const { steps, feed, last } = setup({}, { byHand: true });
    await steps.ask();
    await steps.download();
    expect(feed.download).not.toHaveBeenCalled();
    steps.page();
    expect(feed.page).toHaveBeenCalledTimes(1);
    expect(last()).toBeNull();
  });
});
