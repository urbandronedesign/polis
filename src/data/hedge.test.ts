import { firstAnswer } from './hedge';

const after = <T>(ms: number, v: T, log: string[], name: string) => (stop: AbortSignal) => new Promise<T>((done, fail) => {
  log.push(`${name} asked`);
  stop.addEventListener('abort', () => log.push(`${name} stopped`));
  setTimeout(() => (v instanceof Error ? fail(v) : done(v)), ms);
});

describe('firstAnswer', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('asks only the first server when it answers', async () => {
    const log: string[] = [];
    const p = firstAnswer([after(3000, 'a', log, 'a'), after(1, 'b', log, 'b')]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await p).toBe('a');
    expect(log.filter((l) => l.endsWith('asked'))).toEqual(['a asked']);
  });

  it('asks the second after 8 s of silence, and stops the first', async () => {
    const log: string[] = [];
    const p = firstAnswer([after(60000, 'a', log, 'a'), after(500, 'b', log, 'b')]);
    await vi.advanceTimersByTimeAsync(8600);
    expect(await p).toBe('b');
    expect(log).toContain('a stopped');
  });

  it('asks the second at once when the first fails, and fails only when all have', async () => {
    const log: string[] = [];
    const ok = firstAnswer([after(100, new Error('no') as never, log, 'a'), after(100, 'b', log, 'b')]);
    await vi.advanceTimersByTimeAsync(250);
    expect(await ok).toBe('b');
    const no = firstAnswer([after(100, new Error('one') as never, log, 'a'), after(100, new Error('two') as never, log, 'b')]);
    const seen = expect(no).rejects.toThrow('two');
    await vi.advanceTimersByTimeAsync(300);
    await seen;
  });

  it('still takes a late answer from the first when the second fails', async () => {
    const p = firstAnswer([after(12000, 'a', [], 'a'), after(100, new Error('no') as never, [], 'b')]);
    await vi.advanceTimersByTimeAsync(13000);
    expect(await p).toBe('a');
  });
});
