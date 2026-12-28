/**
 * The list « Analyses du site » of the Volume step. An analysis is fetched when it is chosen, not before, and one at a
 * time colours the model: starting one stops the others, the theme and the simulation maps. Two may live together, the
 * way of the water and its drops, since the second draws the first.
 */

import { clear, el } from '../ui/dom';
import type { Flows, Lent } from '../particles';
import type { Analysis, AnalysisOptions } from './contract';
import type { WaterAnalysis } from './water';
import type { WindfieldAnalysis } from './windfield';

interface Entry { id: string; group: string; title: string; make(o: AnalysisOptions): Promise<Analysis> }

export interface HostOptions extends Omit<AnalysisOptions, 'onStart'> {
  /** An analysis goes on: themes and simulation maps leave the model. */
  onStart(): void;
  /** The transport lines of the view, for the vehicles. */
  lines?: Lent['lines'];
}

export function createAnalyses(o: HostOptions) {
  const made = new Map<string, Promise<Analysis>>();
  const ready = new Map<string, Analysis>();
  let closed = false;
  let chosen = '';
  let active = '';
  let pictured = '';

  const GROUPS = ['Vent et eau', 'Soleil et vues', 'Quartier et rues', 'Sol et plantes', 'Votre relevé'];
  const ENTRIES: Entry[] = [
    { id: 'flux', group: 'Vent et eau', title: 'Vent, eau et transports en mouvement', make: async (x) => {
      const [{ createFlows }, water, wind] = await Promise.all([import('../particles'), get('eau'), get('vent-rues')]);
      return createFlows(x, { lines: o.lines, water: water as WaterAnalysis, streets: (w, signal) => (wind as WindfieldAnalysis).streets(w, signal) });
    } },
    { id: 'vent-rues', group: 'Vent et eau', title: 'Vent entre les immeubles', make: async (x) => (await import('./windfield')).createWindfield(x) },
    { id: 'eau', group: 'Vent et eau', title: 'Où va l’eau', make: async (x) => (await import('./water')).createWater(x) },
    { id: 'vues', group: 'Soleil et vues', title: 'Ce qu’on voit d’ici', make: async (x) => (await import('./views')).createViews(x) },
    { id: 'murs', group: 'Soleil et vues', title: 'Soleil sur les façades', make: async (x) => (await import('./facades')).createFacades(x) },
    { id: 'toits', group: 'Soleil et vues', title: 'Soleil sur les toits', make: async (x) => (await import('./facades')).createRoofs(x) },
    { id: 'ombre-chemin', group: 'Soleil et vues', title: 'Le chemin à l’ombre', make: async (x) => (await import('./shadewalk')).createShadeWalk(x) },
    { id: 'ete-2050', group: 'Soleil et vues', title: 'Un jour d’été en 2050', make: async (x) => (await import('./summer2050')).createSummer2050(x) },
    { id: 'et-si', group: 'Soleil et vues', title: 'Et si l’hypothèse change ?', make: async (x) => (await import('./whatif')).createWhatIf(x) },
    { id: 'forme', group: 'Quartier et rues', title: 'La forme du quartier', make: async (x) => (await import('./form')).createForm(x) },
    { id: 'profils', group: 'Quartier et rues', title: 'Profils des rues', make: async (x) => (await import('./form/streets')).createProfiles(x) },
    { id: 'a-pied', group: 'Quartier et rues', title: 'Vivre ici à pied', make: async (x) => (await import('./access')).createAccess(x) },
    { id: 'existant', group: 'Quartier et rues', title: 'Garder ou démolir ?', make: async (x) => (await import('./existing')).createExisting(x) },
    { id: 'sol', group: 'Sol et plantes', title: 'Sol et plantes', make: async (x) => (await import('./ground')).createGround(x) },
    { id: 'arbres', group: 'Sol et plantes', title: 'Arbres vus, couvert, parc', make: async (x) => (await import('./trees')).createTreesAnalysis(x) },
    { id: 'releve', group: 'Votre relevé', title: 'Relevé de terrain', make: async (x) => (await import('../fielddata/analysis3d')).createFieldAnalysis(x) },
  ];

  const together = (a: string, b: string) => (a === 'flux' && b === 'eau') || (a === 'eau' && b === 'flux');

  function started(id: string): void {
    active = id;
    for (const [other, a] of ready) if (other !== id && !together(id, other)) a.stop();
    o.onStart();
  }
  function get(id: string): Promise<Analysis> {
    let p = made.get(id);
    if (!p) {
      const { onStart: _, lines: __, ...rest } = o;
      p = ENTRIES.find((e) => e.id === id)!.make({ ...rest, onStart: () => started(id) }).then((a) => {
        if (closed) a.dispose();
        else ready.set(id, a);
        return a;
      });
      made.set(id, p);
      // A piece that did not arrive is asked for again next time.
      p.catch(() => made.delete(id));
    }
    return p;
  }

  const body = el('div', { role: 'status' });
  const choice = el('select', { class: 'inp', id: 'an-choice', onchange: () => void show(choice.value) },
    el('option', { value: '' }, 'Choisir une analyse…'),
    ...GROUPS.map((g) => el('optgroup', { label: g }, ...ENTRIES.filter((e) => e.group === g).map((e) => el('option', { value: e.id }, e.title)))));
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Analyses du site'), el('label', { class: 'dv-label', for: 'an-choice' }, 'Analyse'), choice, body);

  async function show(id: string): Promise<void> {
    chosen = id;
    for (const [other, a] of ready) if (other !== id && !together(id, other)) a.stop();
    if (active && active !== id && !together(id, active)) active = '';
    clear(body);
    if (!id) return;
    body.append(el('p', { class: 'srcline' }, 'Chargement…'));
    try {
      const a = await get(id);
      if (closed || chosen !== id) return;
      clear(body);
      body.append(a.root);
    } catch {
      if (closed || chosen !== id) return;
      clear(body);
      body.append(el('p', {}, 'Cette analyse n’a pas pu s’ouvrir.'), el('button', { class: 'btn', type: 'button', onclick: () => void show(id) }, 'Réessayer'));
    }
  }

  type Keyed = Analysis & { withKey?(b: Blob | null): Promise<Blob | null> };
  return {
    root,
    /** A theme or a simulation map goes on. */
    stop(): void { active = ''; for (const a of ready.values()) a.stop(); },
    refresh(): void { for (const a of ready.values()) a.refresh(); },
    /** Before a picture of the view; call what it returns afterwards. */
    pose(): () => void { return (ready.get('flux') as Flows | undefined)?.pose() ?? (() => undefined); },
    async withKey(b: Blob | null): Promise<Blob | null> {
      let out = b;
      pictured = '';
      for (const [id, a] of ready) {
        const keyed = (await (a as Keyed).withKey?.(out)) ?? out;
        if (keyed !== out) pictured = id;
        out = keyed;
      }
      return out;
    },
    /** Of the analysis whose key is on the last picture; empty when there was none. */
    title: () => ENTRIES.find((e) => e.id === pictured)?.title ?? '',
    /** For browser tests. */
    state: () => ({ chosen, active, ready: [...ready.keys()] }),
    show: (id: string) => { choice.value = id; return show(id); },
    dispose(): void { closed = true; for (const a of ready.values()) a.dispose(); ready.clear(); },
  };
}
