/**
 * The page's key to this computer's Polis server (server/session.ts), added to every request to /api and
 * to nothing else. Imported first by main.ts, so that no other file has to know of it.
 */

const STORED = 'polis.page';

/** `closed` is called when the very first answer says that this browser has no key, or an old one. */
export function withKey(real: typeof fetch, page: string, key: () => string | null, closed: () => void): typeof fetch {
  let answered = false;
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, page);
    if (url.origin !== new URL(page).origin || !/^\/api(?:\/|$)/.test(url.pathname)) return real(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const k = key();
    if (k) headers.set('X-Polis-Page', k);
    const res = await real(input, { ...init, headers });
    // Later on, Polis has started again: the person is told, and nothing on screen is lost.
    if (res.headers.get('X-Polis-Session') === 'closed' && !answered) closed();
    else answered = true;
    return res;
  };
}

if (typeof window !== 'undefined' && typeof location !== 'undefined') {
  const stored = () => {
    try {
      return localStorage.getItem(STORED);
    } catch {
      return null;
    }
  };
  window.fetch = withKey(window.fetch.bind(window), location.href, stored, () => location.replace('/ouvrir'));
}
