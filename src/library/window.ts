/**
 * One parcel, one window. Its work has one place in the browser: two windows showing it would write their drawings over
 * each other. Each window takes the parcel it shows, and gives it back when it shows another one or closes.
 */

const locks = () => (typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks);
const name = (parcelId: string) => `polis.parcel.${parcelId}`;
/** On the lab's address the browser has no locks: the windows ask each other. */
const radio = typeof BroadcastChannel === 'undefined' || typeof document === 'undefined' ? null : new BroadcastChannel('polis.parcel');
const ME = `${Date.now()}-${Math.random()}`;
let shown = '';
let giveBack = () => {};
radio?.addEventListener('message', ({ data }: MessageEvent<{ ask?: string; taken?: string; to: string }>) => {
  if (data.ask === shown && shown && data.to !== ME) radio.postMessage({ taken: shown, to: data.to });
});

async function get(parcelId: string): Promise<(() => void) | null> {
  const l = locks();
  if (l) {
    return new Promise((ok) => {
      void l.request(name(parcelId), { ifAvailable: true }, (free) => (free ? new Promise<void>((done) => ok(() => done())) : ok(null))).catch(() => ok(() => {}));
    });
  }
  if (!radio) return () => {};
  return new Promise((ok) => {
    const heard = ({ data }: MessageEvent<{ taken?: string; to: string }>) => { if (data.taken === parcelId && data.to === ME) end(null); };
    const end = (got: (() => void) | null) => { clearTimeout(timer); radio.removeEventListener('message', heard); ok(got); };
    const timer = setTimeout(() => end(() => {}), 300);
    radio.addEventListener('message', heard);
    radio.postMessage({ ask: parcelId, to: ME });
  });
}

let last: Promise<unknown> = Promise.resolve();
/** False when another window shows this parcel: this one then keeps the parcel it had. */
export function takeParcel(parcelId: string): Promise<boolean> {
  const run = last.then(async () => {
    if (parcelId === shown) return true;
    // A page reloaded gives its parcel back a moment later.
    for (let i = 0; i < 10; i++) {
      const got = await get(parcelId);
      if (got) {
        giveBack();
        giveBack = got;
        shown = parcelId;
        return true;
      }
      await new Promise((ok) => setTimeout(ok, 50));
    }
    return false;
  });
  last = run;
  return run;
}
export const ELSEWHERE = 'Cette parcelle est déjà ouverte dans une autre fenêtre de Polis : continuez là-bas, ou fermez cette autre fenêtre puis réessayez.';
