/**
 * Asks servers in turn, but does not wait for a silent one: the next is asked when the one before fails, or has
 * said nothing for `wait` ms. The first good answer wins and the others are stopped.
 */
export function firstAnswer<T>(tries: ((stop: AbortSignal) => Promise<T>)[], wait = 8000): Promise<T> {
  return new Promise((done, fail) => {
    const stop = new AbortController();
    let next = 0;
    let failed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = (): void => {
      clearTimeout(timer);
      if (next >= tries.length) return;
      const mine = next++;
      if (next < tries.length) timer = setTimeout(ask, wait);
      tries[mine](stop.signal).then((v) => {
        clearTimeout(timer);
        done(v);
        stop.abort();
      }, (e: unknown) => {
        if (stop.signal.aborted) return;
        if (++failed === tries.length) fail(e);
        else if (mine === next - 1) ask();
      });
    };
    ask();
  });
}
