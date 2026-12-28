/** « Le chemin à l’ombre » (Volume step): the walk from the parcel to a stop, a park or a school, and its share in shade hour by hour. Facts, no grade. */

import type { Analysis, CreateAnalysis } from '../contract';
import { dayText } from '../../simulation/days';
import { el } from '../../ui/dom';
import { keyed, redraw } from '../facades/kit';
import { dropResult, keepResult, releaseResult } from '../facades/offer';
import type { Options } from '../facades/site';
import { SCREEN } from '../form/draw';
import { button, chart, notes, stepper } from '../form/parts';
import { before, chip, goalOf, group, legend, limits, method, metres, progress, sources, where, which } from './parts';
import { createWalk } from './session';
import { bestOf, shadeOf, unknownOf, type HourShare } from './shade';
import { BAR, bars, keyRows, pc, plan } from './view';

const ID = 'ombre-chemin';
const TITLE = 'Le chemin à l’ombre';
const list = (l: string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}` : l[0]);

/** The hour with most shade, as a fact. When too much is unknown, no hour is named. */
export function bestWords(hours: HourShare[]): string {
  if (!hours.length) return 'Ce jour-là, le soleil ne monte jamais assez haut pour ce calcul.';
  const b = bestOf(hours);
  if (!b) return hours.some((h) => unknownOf(h) > 0.5)
    ? 'Plus de la moitié du chemin n’est pas calculée à certaines heures : Polis ne dit pas quelle heure a le plus d’ombre.'
    : 'Aucune ombre trouvée sur ce chemin, à aucune heure calculée.';
  const when = b.hours.length > 6 ? 'à plusieurs heures' : `à ${list(b.hours.map((h) => `${h} h`))}`;
  return `La plus grande part d’ombre trouvée est ${when} : ${pc(b.share)} du chemin.${b.sure ? '' : ' Des parties ne sont pas calculées : elles peuvent changer cette réponse.'}`;
}

export const createShadeWalk: CreateAnalysis = (options) => {
  const o: Options = options;
  const root = el('section', { class: 'an fx sw' });
  const year = new Date().getFullYear();
  const DAYS: [string, string][] = [[`${year}-06-21`, '21 juin'], [`${year}-09-22`, '22 septembre'], [`${year}-12-21`, '21 décembre']];
  const strip = el('div', { class: 'vw-legend an-legend', hidden: true, role: 'group', 'aria-label': `Légende : ${TITLE}` });
  o.views.append(strip);
  let kept = '';
  const w = createWalk(o, DAYS[0][0], draw);

  function draw(): void {
    const open = !!root.querySelector<HTMLDetailsElement>('.fx-notes')?.open;
    const head = el('p', { class: 'eyebrow' }, TITLE);
    const early = before(w, 'Le trajet à pied vers un arrêt, un parc ou une école, et la part à l’ombre à chaque heure du jour choisi.', 'Chercher le chemin');
    if (early) { strip.hidden = true; kept = ''; return redraw(root, head, ...early); }
    const hours = w.hours();
    const now = hours?.find((h) => h.hour === w.hour) ?? null;
    offer(hours);
    const date = el('input', { class: 'inp', id: 'sw-day', type: 'date', value: w.day, 'aria-label': 'Autre jour', onchange: () => { if (/^\d{4}-\d\d-\d\d$/.test(date.value)) w.setDay(date.value); } });
    redraw(root, head, ...where(w),
      group('Jour', ...DAYS.map(([d, t]) => chip(t, d === w.day, () => w.setDay(d))), date),
      which(w), ...progress(w), ...(w.path ? result(hours, now) : []),
      el('div', { class: 'fx-warn sw-limits' }, ...limits(w).map((t) => el('p', {}, t))),
      notes('Comment c’est calculé', method(w)),
      el('p', { class: 'srcline' }, sources(w)),
      button('Retirer de la maquette', w.stop));
    root.querySelector<HTMLDetailsElement>('.fx-notes')!.open = open;
    legend(strip, w, now, `Calcul de Polis. ${TITLE}`, `Le ${dayText(w.day)}`);
  }

  function result(hours: HourShare[] | null, now: HourShare | null): HTMLElement[] {
    const p = w.path!;
    const s = w.state;
    const out: HTMLElement[] = [el('p', { class: 'fx-lead' }, `${metres(p.m)} le long des rues jusqu’à : ${goalOf(w)}${p.off > 15 ? `, puis environ ${metres(p.off)} hors des rues, non calculés` : ''}.`)];
    if (hours) {
      out.push(el('p', { class: 'sw-big', role: 'status' }, bestWords(hours)));
      if (hours.length) {
        const b = bars(hours, w.hour, 'swb', SCREEN);
        out.push(
          el('p', { class: 'srcline' }, `Part du chemin, le ${dayText(w.day)}, heure légale, si le ciel est sans nuage. Touchez une heure.`),
          chart(`Part du chemin à l’ombre par heure : ${hours.map((h) => `${h.hour} h, ${pc(shadeOf(h))}${unknownOf(h) ? `, non calculé ${pc(unknownOf(h))}` : ''}`).join(' ; ')}.`, BAR.w, BAR.h, b.svg, (x) => w.setHour(b.hourAt(x))),
          stepper('Heure', `${w.hour} h`, (d) => { const i = hours.findIndex((h) => h.hour === w.hour); w.setHour(hours[(i + d + hours.length) % hours.length].hour); }));
      }
      if (now) out.push(el('ul', { class: 'sw-key', 'aria-label': `À ${now.hour} h` }, ...keyRows(now, p.m, 'swk', SCREEN).map((r) => { const li = el('li', {}, r.words); li.insertAdjacentHTML('afterbegin', r.svg); return li; })));
    }
    if (s.is === 'on' && w.target) out.push(chart(`Plan du chemin vers ${goalOf(w)}${now ? `, à ${now.hour} h` : ''}.`, 340, 340, plan(s.net.ways.map((x) => x.line), w.pieces, w.row(), o.parcel, w.target.at, 340, SCREEN)));
    return out;
  }

  /** One sentence for the synthesis and the document: only when no unknown part can overturn it. */
  function offer(hours: HourShare[] | null): void {
    const b = hours && bestOf(hours);
    const text = b?.sure && w.target && w.path
      ? `Sur le chemin à pied vers : ${goalOf(w)} (${metres(w.path.m)}), le ${dayText(w.day)} par ciel sans nuage, ${w.project ? 'avec le projet' : 'dans l’état actuel'}, la plus grande part d’ombre calculée est ${pc(b.share)}, à ${list(b.hours.map((h) => `${h} h`))}. ${w.trees.words()}` : '';
    const mark = `${text}${w.basis?.all ?? ''}`;
    if (mark === kept) return;
    kept = mark;
    if (!text || !w.basis) return dropResult(ID);
    keepResult(o, w.basis, { id: ID, title: TITLE, text, source: sources(w) });
  }

  draw();
  const made: Analysis & { withKey(b: Blob | null): Promise<Blob | null>; state(): unknown } = {
    id: ID, title: TITLE, root, stop: w.stop, refresh: w.refresh,
    dispose() { releaseResult(ID); w.dispose(); strip.remove(); root.remove(); },
    withKey: (b) => keyed(strip, b),
    /** For browser tests. */
    state: () => ({ is: w.state.is, target: w.target?.name ?? null, metres: w.path?.m ?? null, day: w.day, hour: w.hour, hours: w.hours(), status: w.status, failed: w.failed }),
  };
  return made;
};
