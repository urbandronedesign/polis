/** « Appels aux services »: what Polis asked the public services, and what it did not have to ask again. */

import { el } from '../ui/dom';
import { PREFIX } from './cache';
import { gateway, oldAnswers } from './gateway';
import type { CallsAnswer, ServiceCalls } from './sources';

const n = (v: number): string => v.toLocaleString('fr-FR');
const many = (v: number, one: string, more: string): string => `${n(v)} ${v > 1 ? more : one}`;
export const weight = (b: number): string => (b >= 1e9 ? `${n(Math.round(b / 1e8) / 10)} Go` : b >= 1e6 ? `${n(Math.round(b / 1e6))} Mo` : b >= 1e3 ? `${n(Math.round(b / 1e3))} ko` : many(b, 'octet', 'octets'));
const day = (at: number): string => new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const line = (k: string, v: string): HTMLElement => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
const made = (c: { calls: number; failures: number }): string => `${many(c.calls, 'fait', 'faits')}${c.failures ? ` (dont ${many(c.failures, 'échec', 'échecs')})` : ''}`;
const sum = (l: ServiceCalls[], k: 'calls' | 'avoided' | 'failures'): number => l.reduce((t, c) => t + c[k], 0);

/** Everything the page keeps of the services; the person's own work and choices are elsewhere. */
export function forget(store: Storage = localStorage): void {
  for (const k of Array.from({ length: store.length }, (_, i) => store.key(i)!)) if (k.startsWith(PREFIX)) store.removeItem(k);
}

function counts(title: string, l: ServiceCalls[]): HTMLElement {
  const box = el('details', { class: 'more' }, el('summary', {}, el('span', {}, `${title} : ${made({ calls: sum(l, 'calls'), failures: sum(l, 'failures') })}, ${many(sum(l, 'avoided'), 'évité', 'évités')}`)));
  if (!l.length) box.append(el('p', { class: 'srcline' }, 'Rien n’a été demandé.'));
  for (const c of [...l].sort((a, b) => b.calls + b.avoided - a.calls - a.avoided)) box.append(line(c.name, `${made(c)} · ${many(c.avoided, 'évité', 'évités')}`));
  return box;
}

/** `again`: opens the present parcel once more, after the button. Without it, the person is told to choose it again. */
export function callsPanel(again?: () => void): HTMLElement {
  const body = el('div', { 'aria-live': 'polite' }, el('p', { class: 'srcline' }, 'Lecture…'));
  const said = el('p', { class: 'srcline', role: 'status' });
  const show = (a: CallsAnswer | null) => {
    const own = [...(gateway()?.own() ?? [])];
    body.replaceChildren(
      ...oldAnswers().map((o) => el('p', { class: 'banner-kb' }, `${o.name} ne répond pas : Polis montre sa réponse du ${day(o.at)}.`)),
      ...(a ? [
        counts('Aujourd’hui', a.today), counts('Sur 30 jours', a.month),
        el('p', { class: 'srcline' }, `${many(a.kept.answers, 'réponse gardée', 'réponses gardées')} sur l’ordinateur qui fait tourner Polis (${weight(a.kept.bytes)}). « Évité » : la réponse était déjà là, pour cette parcelle, une voisine ou un autre poste.`),
      ] : [
        ...own.map(([, c]) => line(c.name, made(c))),
        el('p', { class: 'srcline' }, own.length ? 'Appels de cette page seulement : ce Polis ne garde pas les réponses pour les autres projets.' : 'Pas de compte disponible pour l’instant.'),
      ]),
    );
  };
  const read = () => void (gateway()?.calls() ?? Promise.resolve(null)).then(show, () => show(null));
  read();
  return el('section', { style: 'margin-top:18px' },
    el('h3', { class: 'eyebrow' }, 'Appels aux services'),
    el('p', { class: 'srcline' }, 'Polis demande ses données à des services publics gratuits. Il garde leurs réponses pour ne pas redemander la même chose.'),
    body,
    el('button', { class: 'btn', type: 'button', onclick: () => {
      gateway()?.refresh();
      forget();
      said.textContent = again ? 'Polis redemande les données de cette parcelle.' : 'C’est noté : choisissez de nouveau la parcelle pour lire les données du jour.';
      again?.();
      read();
    } }, 'Redemander aux services'),
    said);
}
