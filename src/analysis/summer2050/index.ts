/** « Un jour d’été en 2050 » (Volume step): the shaded walk on a hot day of a climate model. Never the site itself, never the night. */

import type { Analysis, CreateAnalysis } from '../contract';
import { haversineM } from '../../data/geometry';
import { el } from '../../ui/dom';
import { keyed, redraw } from '../facades/kit';
import type { Options } from '../facades/site';
import { fr, SCREEN } from '../form/draw';
import { button, chart, notes, stepper, table } from '../form/parts';
import { before, chip, goalOf, group, legend, limits, method, metres, progress, sources, where, which } from '../shadewalk/parts';
import { createWalk } from '../shadewalk/session';
import { shadeOf, unknownOf } from '../shadewalk/shade';
import { BAR, bars, keyRows, pc } from '../shadewalk/view';
import { loadSummer, zoneOf, type Extract, type HotDay, type Kind, type Station } from './data';
import { feltDay, type FeltHour, type Span } from './felt';

const ID = 'ete-2050';
const TITLE = 'Un jour d’été en 2050';
const KINDS: Record<Kind, string> = { type: 'Année type', vague: 'Avec vague de chaleur' };

const span = (s: Span | null): string => {
  if (!s) return 'non calculé';
  const [a, b] = s.map((v) => fr(v));
  return a === b ? `${a} °C` : `${a} à ${b} °C`;
};
const dayName = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' });

export const createSummer2050: CreateAnalysis = (options) => {
  const o: Options = options;
  const zone = zoneOf(o.dossier.parcel.codeInsee);
  const [lon, lat] = o.frame.toLonLat([0, 0]);
  const root = el('section', { class: 'an fx sw' });
  const strip = el('div', { class: 'vw-legend an-legend', hidden: true, role: 'group', 'aria-label': `Légende : ${TITLE}` });
  o.views.append(strip);
  type State = { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | { is: 'none' } | { is: 'on'; all: Extract[]; cur: Extract; station: Station; day: HotDay; felt: FeltHour[] };
  let state: State = { is: 'off' };
  let turn = 0;
  const w = createWalk(o, '2050-07-15', draw);

  async function open(): Promise<void> {
    const mine = ++turn;
    state = { is: 'busy' };
    draw();
    try {
      const got = (await loadSummer()).filter((x) => x.stations[zone!.station]?.days.length);
      if (mine !== turn) return;
      if (!got.length) { state = { is: 'none' }; draw(); return; }
      take(got, got.find((x) => x.kind === 'type') ?? got[0]);
    } catch (e) {
      if (mine !== turn) return;
      state = { is: 'failed', text: (e as Error).message };
      draw();
    }
  }
  function take(all: Extract[], cur: Extract, day?: HotDay): void {
    const station = cur.stations[zone!.station];
    const d = day ?? station.days[0];
    state = { is: 'on', all, cur, station, day: d, felt: feltDay(station, d) };
    // Redraws the panel, whether a walk is there or not.
    w.setDay(d.day);
    if (w.state.is !== 'on') draw();
  }
  function stop(): void {
    turn++;
    if (state.is === 'off') return;
    state = { is: 'off' };
    w.stop();
    draw();
  }

  function draw(): void {
    const wide = !!root.querySelector<HTMLDetailsElement>('.fx-notes')?.open;
    const head = el('p', { class: 'eyebrow' }, TITLE);
    strip.hidden = true;
    if (!zone) return redraw(root, head, el('p', { class: 'missing' }, 'Polis n’a retenu une station de référence que pour Paris et la Loire-Atlantique.'));
    const s = state;
    if (s.is === 'off') return redraw(root, head, el('p', { class: 'srcline' }, `Une journée chaude d’un modèle climatique, à la station de ${zone.name}, et la part à l’ombre d’un trajet à pied depuis la parcelle.`), button('Ouvrir la journée', () => void open()));
    if (s.is === 'busy') return redraw(root, head, el('p', { class: 'srcline', role: 'status' }, 'Chargement…'), button('Arrêter le calcul', stop));
    if (s.is === 'failed') return redraw(root, head, el('p', { class: 'missing', role: 'status' }, `Données non lues (${s.text}).`), button('Réessayer', () => void open()));
    if (s.is === 'none') return redraw(root, head, el('p', { class: 'missing', role: 'status' }, 'Données non préparées : aucune valeur n’est montrée. Une personne doit télécharger le fichier de l’ADEME, dont le site refuse les programmes, puis lancer scripts/summer-2050.mjs. Le mode d’emploi est au début de ce script.'));
    const km = haversineM(lon, lat, s.station.lon, s.station.lat) / 1000;
    redraw(root, head,
      el('p', { class: 'fx-lead' }, `Modèle climatique, France à +2,7 °C, le niveau de référence pour 2050. Station de ${zone.name}, zone climatique ${zone.zone}, à environ ${fr(km)} km : ce n’est pas le site.`),
      el('div', { class: 'fx-warn sw-limits' }, ...warn(s.cur).map((t) => el('p', {}, t))),
      s.all.length > 1 && group('Fichier', ...s.all.map((x) => chip(KINDS[x.kind], x === s.cur, () => take(s.all, x)))),
      group(`Jours les plus chauds du fichier (${KINDS[s.cur.kind].toLowerCase()})`, ...s.station.days.map((d) => chip(`${dayName(d.day)} : ${fr(d.max, 1)} °C`, d === s.day, () => take(s.all, s.cur, d)))),
      weather(s.felt),
      ...(before(w, 'La part à l’ombre du trajet vers un arrêt, un parc ou une école, ce jour-là, avec les immeubles et les arbres d’aujourd’hui.', 'Chercher le chemin') ?? walk()),
      notes('Comment c’est calculé', words()),
      el('p', { class: 'srcline' }, `Air, humidité, vent, rayonnement : ${s.cur.source}, ${s.cur.licence}, extrait du ${s.cur.made.split('-').reverse().join('/')}. Ressenti : calcul de Polis (UTCI). ${w.state.is === 'on' ? sources(w) : ''}`),
      button('Fermer', stop));
    root.querySelector<HTMLDetailsElement>('.fx-notes')!.open = wide;
    if (w.state.is === 'on') legend(strip, w, w.hours()?.find((h) => h.hour === w.hour) ?? null, `Modèle +2,7 °C, station de ${zone.name}, pas le site. Chemin à l’ombre`, `Le ${dayName(s.day.day)} du fichier`);
  }

  const warn = (x: Extract): string[] => [
    'La chaleur gardée par la ville n’est pas comptée : dans une rue dense, il peut faire plus chaud. Rien n’est dit de la nuit.',
    'Un seul modèle, une seule station : un autre modèle donnerait d’autres valeurs.',
    ...(x.checked ? [] : ['Le niveau +2,7 °C n’est pas écrit dans le fichier : il est indiqué par la personne qui l’a préparé.']),
  ];
  function weather(felt: FeltHour[]): HTMLElement {
    const hours = w.hours();
    return table(['Heure', 'Air', 'Ressenti au soleil', 'Ressenti à l’ombre', 'Chemin à l’ombre'], felt.map((f) => {
      const h = hours?.find((x) => x.hour === f.hour);
      return [`${f.hour} h`, `${fr(f.ta, 1)} °C`, span(f.sun), span(f.shade), h ? `${pc(shadeOf(h))}${unknownOf(h) ? ` (non calculé : ${pc(unknownOf(h))})` : ''}` : '—'];
    }), 'De jour. Air : modèle. Ressenti : calculé sur un sol sombre et dégagé, sans immeuble autour');
  }
  function walk(): HTMLElement[] {
    const hours = w.hours();
    const now = hours?.find((h) => h.hour === w.hour);
    const out: HTMLElement[] = [...where(w), which(w), ...progress(w)];
    if (w.path) out.push(el('p', { class: 'fx-lead' }, `${metres(w.path.m)} le long des rues jusqu’à : ${goalOf(w)}.`));
    if (hours && now && w.path) {
      const b = bars(hours, w.hour, 'sfb', SCREEN);
      out.push(
        chart(`Part du chemin à l’ombre par heure : ${hours.map((h) => `${h.hour} h, ${pc(shadeOf(h))}${unknownOf(h) ? `, non calculé ${pc(unknownOf(h))}` : ''}`).join(' ; ')}.`, BAR.w, BAR.h, b.svg, (x) => w.setHour(b.hourAt(x))),
        stepper('Heure', `${w.hour} h`, (d) => { const i = hours.findIndex((h) => h.hour === w.hour); w.setHour(hours[(i + d + hours.length) % hours.length].hour); }),
        el('ul', { class: 'sw-key', 'aria-label': `À ${now.hour} h` }, ...keyRows(now, w.path.m, 'sfk', SCREEN).map((r) => { const li = el('li', {}, r.words); li.insertAdjacentHTML('afterbegin', r.svg); return li; })));
    }
    out.push(el('div', { class: 'fx-warn sw-limits' }, ...limits(w).map((t) => el('p', {}, t))), button('Retirer de la maquette', w.stop));
    return out;
  }
  const words = (): string[] => [
    'Le fichier est une année fabriquée : chaque mois vient d’une année simulée par le modèle CNRM-AROME, corrigée avec des mesures de la station. Le jour affiché n’est donc pas un vrai jour de 2050. « +2,7 °C » est le réchauffement moyen de la France depuis 1850-1900, pas l’écart de ce jour-là.',
    'Les valeurs du fichier ne sont pas retouchées. Quand une valeur manque, ou que les trois rayonnements ne s’accordent pas, le ressenti n’est pas calculé.',
    'Le ressenti (UTCI) a deux valeurs : avec le vent du fichier, et avec 30 % de ce vent pour un lieu abrité. La température du sol est estimée d’après la hauteur du soleil, pas mesurée. Entre des immeubles, le ressenti réel est différent.',
    'Heure légale d’été, comme aujourd’hui. L’ombre suppose un ciel sans nuage, même quand le modèle en met.',
    ...method(w),
  ];

  draw();
  const made: Analysis & { withKey(b: Blob | null): Promise<Blob | null>; state(): unknown } = {
    id: ID, title: TITLE, root, stop, refresh: w.refresh,
    dispose() { turn++; w.dispose(); strip.remove(); root.remove(); },
    withKey: (b) => keyed(strip, b),
    /** For browser tests. */
    state: () => ({ is: state.is, walk: w.state.is, day: w.day, hour: w.hour, hours: w.hours(), felt: state.is === 'on' ? state.felt : null }),
  };
  return made;
};
