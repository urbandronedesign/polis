/**
 * The steps of an update, without Electron: what is offered, what each answer does, what the page shows.
 * The page only displays a step and names an answer (src/ui/update.ts). An answer that does not fit the step does nothing.
 */

import type { UpdateState } from '../src/ui/desktop';

export interface Feed {
  /** The number of the newer version, or null. */
  check(): Promise<string | null>;
  download(percent: (p: number) => void): Promise<void>;
  /** Closes Polis, installs, opens it again. */
  install(): void;
  /** The download page, in the person's browser. */
  page(): void;
}

export interface Surroundings {
  feed: Feed;
  current: string;
  /** Not the installed app: there is nothing to replace. */
  unpackaged: boolean;
  /** A Mac refuses to replace an app that has no paid Apple signature: the person installs it by hand. */
  byHand: boolean;
  /** Other computers are using this Polis now, and closing it would stop them. */
  sharing(): boolean;
  /** `focus`: the person has just asked, so the card may take the keyboard. */
  show(state: UpdateState | null, focus: boolean): void;
}

export function updateSteps({ feed, current, unpackaged, byHand, sharing, show }: Surroundings) {
  let state: UpdateState | null = null;
  let hidden = true;
  const send = (focus = false) => show(hidden ? null : state, focus);
  const set = (next: UpdateState, visible = !hidden, focus = false) => {
    state = next;
    hidden = !visible;
    send(focus);
  };
  const ready = (version: string) => set({ step: 'ready', version, sharing: sharing() }, true);
  const fail = (what: 'check' | 'download' | 'install', visible: boolean, e: unknown) => {
    console.warn('Update', e);
    set({ step: 'failed', what }, visible);
  };

  async function check(asked: boolean): Promise<void> {
    if (unpackaged) return void (asked && set({ step: 'unpackaged' }, true, true));
    set({ step: 'checking' }, asked, asked);
    try {
      const version = await feed.check();
      if (version) set({ step: 'offer', version, current, byHand }, true);
      else set({ step: 'none', current });
    } catch (e) {
      fail('check', !hidden, e);
    }
  }

  return {
    /** From the menu: always shows something. */
    async ask(): Promise<void> {
      if (state?.step === 'ready') return set({ ...state, sharing: sharing() }, true, true);
      if (state?.step === 'checking' || state?.step === 'loading' || state?.step === 'installing') return set(state, true, true);
      await check(true);
    },
    /** At launch: silent unless there is a new version. */
    async quietly(): Promise<void> { if (!state) await check(false); },
    async download(): Promise<void> {
      if (state?.step !== 'offer' || state.byHand) return;
      const { version } = state;
      let percent = 0;
      set({ step: 'loading', version, percent }, true);
      try {
        await feed.download((p) => {
          const whole = Math.min(100, Math.floor(p));
          if (state?.step !== 'loading' || !(whole > percent)) return;
          percent = whole;
          set({ step: 'loading', version, percent });
        });
        ready(version);
      } catch (e) {
        fail('download', true, e);
      }
    },
    restart(): void {
      if (state?.step !== 'ready') return;
      // Sharing began since the card was drawn: say so first, the person answers again.
      if (sharing() !== state.sharing) return ready(state.version);
      set({ step: 'installing', version: state.version }, true);
      try { feed.install(); } catch (e) { fail('install', true, e); }
    },
    page(): void {
      if (state?.step !== 'offer' || !state.byHand) return;
      hidden = true;
      send();
      feed.page();
    },
    /** Puts the card away. A download goes on, and says when it is done. */
    later(): void {
      hidden = true;
      send();
    },
    /** Said by the updater outside of any call: it matters only while installing. */
    broken(e: unknown): void { if (state?.step === 'installing') fail('install', true, e); },
    /** The page was reloaded and has forgotten. */
    again(): void { if (!hidden) send(); },
    state: () => state,
  };
}
