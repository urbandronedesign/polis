/**
 * The update card of the installed app, at the bottom right above the assistant. It never blocks the work.
 * desktop/updateSteps.ts decides; this only shows the step it is told and names the answer.
 */

import './update.css';
import { askApp, type AppAction, type UpdateState } from './desktop';
import { el } from './dom';

export interface CardText {
  title: string;
  text: string;
  /** What moves on; the first is the main one. */
  actions: { label: string; ask: AppAction }[];
  /** The button that puts the card away. */
  away?: string;
  percent?: number;
  /** The version whose list of changes can be read. */
  news?: string;
  warn?: boolean;
}

const KEPT = 'Vos dessins et vos réglages sont gardés.';
const FAILED = {
  check: ['La recherche de mise à jour n’a pas abouti.', 'Vérifiez la connexion à internet, puis réessayez.'],
  download: ['Le téléchargement n’a pas abouti.', 'Votre version reste en place. Vérifiez la connexion à internet, puis réessayez.'],
  install: ['L’installation n’a pas commencé.', 'Votre version reste en place. Fermez Polis, ouvrez-le de nouveau, puis réessayez.'],
} as const;

export function cardText(s: UpdateState): CardText {
  switch (s.step) {
    case 'unpackaged': return { title: 'Pas de mise à jour ici', text: 'Seul Polis installé se met à jour.', actions: [], away: 'Fermer' };
    case 'checking': return { title: 'Mise à jour', text: 'Recherche d’une nouvelle version…', actions: [], away: 'Masquer' };
    case 'none': return { title: 'Polis est à jour', text: `Vous avez la dernière version (${s.current}).`, actions: [], away: 'Fermer' };
    case 'offer': return {
      title: `Polis ${s.version} est disponible`,
      text: `Vous avez la version ${s.current}. ` + (s.byHand
        ? `Sur Mac, téléchargez la nouvelle version et remplacez l’ancienne dans Applications. ${KEPT}`
        : `Environ 120 Mo ; vous pouvez continuer à travailler pendant le téléchargement. ${KEPT}`),
      actions: [s.byHand ? { label: 'Ouvrir la page', ask: 'update-page' } : { label: 'Télécharger', ask: 'update-download' }],
      away: 'Plus tard', news: s.version,
    };
    case 'loading': return { title: `Téléchargement de Polis ${s.version}`, text: 'Vous pouvez continuer à travailler.', actions: [], away: 'Masquer', percent: s.percent };
    case 'ready': return {
      title: `Polis ${s.version} est prêt`,
      text: s.sharing
        ? 'Polis est partagé en ce moment : redémarrer coupe les autres ordinateurs. Avec « Plus tard », Polis le proposera de nouveau à la prochaine ouverture.'
        : 'Polis se ferme, s’installe, puis s’ouvre de nouveau. Avec « Plus tard », il le proposera de nouveau à la prochaine ouverture.',
      actions: [{ label: 'Redémarrer maintenant', ask: 'update-restart' }], away: 'Plus tard',
    };
    case 'installing': return { title: `Installation de Polis ${s.version}`, text: 'Polis va se fermer, puis s’ouvrir de nouveau.', actions: [] };
    case 'failed': return { title: FAILED[s.what][0], text: FAILED[s.what][1], actions: [{ label: 'Réessayer', ask: 'update' }], away: 'Fermer', warn: true };
  }
}

export function mountUpdateCard(): void {
  // Always in the page, so that a screen reader hears each new step.
  const words = el('div', { role: 'status' });
  const rest = el('div', { class: 'up-rest' });
  const card = el('section', { class: 'up-card', 'aria-label': 'Mise à jour de Polis', tabindex: '-1', hidden: true }, words, rest);
  document.body.append(card);
  let drawn = '';
  let before: Element | null = null;

  const away = () => askApp('update-later');
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !card.querySelector('.up-away')) return;
    e.stopPropagation(); // not also the tool or the page behind
    away();
  });

  function draw(state: UpdateState | null, focus: boolean): void {
    const inside = card.contains(document.activeElement);
    if (!state) {
      drawn = '';
      card.hidden = true;
      words.replaceChildren();
      rest.replaceChildren();
      if (inside && before instanceof HTMLElement && before.isConnected) before.focus();
      return;
    }
    const t = cardText(state);
    const key = JSON.stringify({ ...t, percent: undefined });
    if (key !== drawn) {
      drawn = key;
      card.hidden = false;
      card.classList.toggle('warn', !!t.warn);
      words.replaceChildren(el('h2', {}, t.title), el('p', {}, t.text));
      rest.replaceChildren(...[
        t.percent !== undefined && el('div', { class: 'up-load' }, el('progress', { max: 100, 'aria-label': 'Téléchargement' }), el('span', {})),
        t.news && el('a', { href: `https://github.com/urbandronedesign/polis/releases/tag/v${encodeURIComponent(t.news)}`, target: '_blank', rel: 'noopener' }, 'Voir les nouveautés'),
        (t.actions.length > 0 || t.away) && el('div', { class: 'actions' },
          ...t.actions.map((a) => el('button', { class: 'btn primary', type: 'button', onclick: () => askApp(a.ask) }, a.label)),
          t.away && el('button', { class: 'btn up-away', type: 'button', onclick: away }, t.away)),
      ].filter((n) => n instanceof Node));
    }
    if (t.percent !== undefined) {
      rest.querySelector('progress')!.value = t.percent;
      rest.querySelector('.up-load span')!.textContent = `${t.percent} %`;
    }
    // Never at launch: the person may be typing. After an answer, the button that had the keyboard is gone.
    if (focus && !inside) before = document.activeElement;
    if (focus || (inside && !card.contains(document.activeElement))) card.focus();
  }

  document.addEventListener('polis:update', (e) => {
    const { state, focus } = (e as CustomEvent<{ state: UpdateState | null; focus: boolean }>).detail;
    draw(state, focus);
  });
}
