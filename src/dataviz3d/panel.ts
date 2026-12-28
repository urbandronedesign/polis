/** How the themes are chosen and their legend shown. Looks only: what is said comes from index.ts, so that this file can be redone alone. */

import './dataviz3d.css';
import { clear, el } from '../ui/dom';
import { sourceLine, type Legend } from './legend';
import { GROUPS, type Extent, type Theme } from './themes';

export interface View {
  themes: Theme[];
  theme: Theme | null;
  state: 'loading' | 'failed' | 'uncovered' | 'empty' | 'ready';
  /** Why, when it is not drawn. */
  why: string;
  extent: Extent;
  /** Strength of the colours. */
  veil: number;
  legend: Legend | null;
  /** What was clicked. */
  reading: string | null;
  transport: boolean;
}
export interface Asked { theme(id: string): void; extent(e: Extent): void; veil(v: number): void; transport(on: boolean): void; retry(): void; unread(): void }

export const EXTENT_NAMES: Record<Extent, string> = { site: 'Site (400 m)', quartier: 'Quartier (1 km)' };
const VEILS: [number, string][] = [[0.8, 'Claires'], [1, 'Pleines']];

export function createPanel(host: HTMLElement, views: HTMLElement, ask: Asked) {
  const choice = el('select', { class: 'inp', id: 'dv-theme', onchange: () => ask.theme(choice.value) });
  const about = el('div', { role: 'status' });
  const lines = el('input', { type: 'checkbox', onchange: () => ask.transport(lines.checked) });
  const root = el('section', { class: 'dv' }, el('p', { class: 'eyebrow' }, 'Données sur la maquette'),
    el('label', { class: 'dv-label', for: 'dv-theme' }, 'Thème affiché'), choice, about,
    el('label', { class: 'dv-check' }, lines, 'Ajouter les lignes et arrêts de transport'));
  const strip = el('div', { class: 'vw-legend dv-legend', hidden: true, role: 'group', 'aria-label': 'Légende du thème' });
  views.append(strip);
  const tip = el('div', { class: 'vw-tip dv-tip', hidden: true });
  const here = el('div', { class: 'dv-here', hidden: true }, 'Votre parcelle');
  host.append(here, tip);

  const chips = <T,>(title: string, all: [T, string][], now: T, pick: (v: T) => void) =>
    el('div', { class: 'dv-chips', role: 'group', 'aria-label': title }, el('span', { class: 'muted' }, title),
      ...all.map(([v, label]) => el('button', { class: `chip${v === now ? ' on' : ''}`, 'aria-pressed': String(v === now), onclick: () => pick(v) }, label)));

  const tools = (v: View, t: Theme) => el('div', { class: 'dv-tools' },
    t.extents.length > 1 ? chips('Étendue', (['site', 'quartier'] as const).map((e): [Extent, string] => [e, EXTENT_NAMES[e]]), v.extent, ask.extent) : null,
    chips('Couleurs', VEILS, v.veil, ask.veil),
    el('button', { class: 'btn', onclick: () => { ask.theme(''); choice.focus(); } }, 'Retirer le thème'));

  let listed = '';
  function draw(v: View): void {
    const now = v.themes.map((t) => t.id).join();
    if (now !== listed) {
      listed = now;
      clear(choice);
      choice.append(el('option', { value: '' }, 'Aucun : maquette blanche'), ...GROUPS.flatMap((g) => {
        const own = v.themes.filter((t) => t.group === g);
        return own.length ? [el('optgroup', { label: g }, ...own.map((t) => el('option', { value: t.id }, t.title)))] : [];
      }));
    }
    choice.value = v.theme?.id ?? '';
    lines.checked = v.transport;
    clear(about);
    if (v.theme) {
      if (v.state === 'loading') about.append(el('p', { class: 'srcline' }, `${v.theme.title} : chargement…`));
      if (v.state === 'failed') about.append(el('div', { class: 'missing' }, v.why, ' ', el('button', { class: 'btn', onclick: () => ask.retry() }, 'Réessayer')));
      if (v.state === 'uncovered') about.append(el('p', { class: 'dv-plain' }, v.why));
      if (v.state === 'empty') about.append(el('p', { class: 'srcline' }, 'La source a répondu : rien de ce thème ici.'));
      if (v.state === 'ready') about.append(el('p', { class: 'srcline' }, v.theme.grain));
    }

    // Drawn again on every change: the keyboard must stay where it was.
    const focus = strip.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
    clear(strip);
    const l = v.legend;
    const waiting = !!v.theme && v.state === 'loading' && !l;
    strip.hidden = !v.theme || (!l && !waiting);
    if (waiting) strip.append(el('div', { class: 'dv-title' }, el('strong', {}, v.theme!.title), el('span', { class: 'muted' }, 'Chargement… La maquette reste blanche en attendant.')),
      tools(v, v.theme!));
    if (!l || !v.theme) return;
    strip.append(
      el('div', { class: 'dv-title' }, el('strong', {}, l.title), el('span', { class: 'muted' }, l.sub), l.warn ? el('span', { class: 'dv-warn' }, l.warn) : null, l.advice ? el('strong', { class: 'dv-advice' }, l.advice) : null),
      tools(v, v.theme),
      // What it says of the parcel comes first: a long key must not push it out of sight.
      ...(l.nothing ? [el('p', { class: 'dv-line' }, el('strong', {}, l.nothing))] : []),
      ...(l.total ? [el('p', { class: 'dv-line' }, el('strong', {}, l.total))] : []),
      el('ul', { class: 'dv-rows' }, ...l.rows.map((r) => {
        const pic = el('img', { alt: '', width: 28, height: 16, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(r.swatch)}` });
        return el('li', {}, pic, el('span', {}, r.label), r.value ? el('span', { class: 'mono muted' }, r.value) : null);
      })),
      ...(l.colour ? [el('p', { class: 'dv-line' }, l.colour)] : []),
      el('p', { class: 'dv-read', role: 'status' }, el('span', { class: 'muted' }, 'Lecture : '), v.reading ?? 'cliquez ou touchez la maquette.',
        v.reading ? el('button', { class: 'chip', onclick: () => ask.unread() }, 'Effacer') : null),
      el('p', { class: 'dv-line' }, l.grain, ' ', el('span', { class: 'muted' }, sourceLine(l))),
      el('details', { class: 'dv-line' }, el('summary', {}, 'Comment lire ce thème'), ...[l.counted, ...l.notes].filter(Boolean).map((n) => el('p', {}, n))),
    );
    if (focus) [...strip.querySelectorAll<HTMLElement>('button, summary')].find((b) => b.textContent === focus)?.focus();
  }

  return {
    root, draw,
    /** Over the pointer: the names of the transport lines take the place under it. */
    say(text: string | null, x: number, y: number): void {
      tip.hidden = !text;
      if (!text) return;
      tip.textContent = text;
      const [w, h] = [tip.offsetWidth, tip.offsetHeight];
      tip.style.transform = `translate(${Math.max(4, Math.min(x + 14, host.clientWidth - w - 4))}px, ${Math.max(4, y - h - 12)}px)`;
    },
    parcelAt(p: [number, number] | null, unseen = false): void {
      here.hidden = !p;
      here.style.visibility = unseen ? 'hidden' : ''; // still measured, for the exported picture
      if (p) here.style.transform = `translate(${Math.round(p[0] - here.offsetWidth / 2)}px, ${Math.round(p[1] - here.offsetHeight)}px)`;
    },
    parcelBox: () => (here.hidden ? null : { w: here.offsetWidth, h: here.offsetHeight }),
    dispose(): void { root.remove(); strip.remove(); tip.remove(); here.remove(); },
  };
}
