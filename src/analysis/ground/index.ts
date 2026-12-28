/** « Sol et plantes » in the workshop. Entry point: `createGround` (analysis/contract.ts). */

import { fetchContext, type ContextData } from '../../context/data';
import { inAny } from '../../context/themes/risques/shapes';
import { lonLat } from '../../context/themes/environnement/shared';
import { loadTrees, sourceText, type TreeData } from '../../data/trees';
import { clear, el } from '../../ui/dom';
import type { Pt } from '../../volume/frame';
import { areaOutsideAll, pathsArea, unionArea } from '../../volume/shape';
import type { Analysis, AnalysisOptions } from '../contract';
import { keepProof } from '../form/proof';
import { createShell } from '../water/shell';
import { COVERS, FIELDS, NOTHING, planOf, REACH, ZONES, type CoverId, type Entered, type Plan, type Shares } from './cover';
import { createReader, loadUnder, PORTAL, UNDER_SOURCE, type Loaded, type Under } from './load';
import { fr, NOTES, pct, proofOf, RIGHT, secondText, soil, wordsOf, type GroundData } from './map';

const WARN = 'Vu d’avion et lu par un programme : le sol sous les arbres n’est pas connu.';
/** A gap between two dates smaller than this may only be another reading of the same ground (points). */
const SAME = 5;
const ENTRY: Record<keyof Entered, string> = { sol: '#a9d98f', dalle: '#d4ecc6', mineral: '#e6c98a', revetu: '#bdb9b0', toit: '#a9d98f' };
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A bar whose pieces add up to its length. The same figures are always written beside it. */
export function barSvg(parts: { v: number; fill: string; mark?: 'dots' | 'lines' }[], label: string): string {
  const all = parts.reduce((s, p) => s + p.v, 0) || 1;
  let x = 0;
  const id = `b${Math.random().toString(36).slice(2, 8)}`;
  return `<svg viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${escape(label)}"><defs><pattern id="${id}d" width="1.4" height="3" patternUnits="userSpaceOnUse"><ellipse cx=".5" cy="1" rx=".28" ry=".7" fill="#1f5c2b"/></pattern><pattern id="${id}l" width="1.6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L1.6 0" stroke="#8a8473" stroke-width=".3"/></pattern></defs>${parts.filter((p) => p.v > 0).map((p) => {
    const w = (100 * p.v) / all;
    const r = `x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="6"`;
    x += w;
    return `<rect ${r} fill="${p.fill}"/>${p.mark ? `<rect ${r} fill="url(#${id}${p.mark === 'dots' ? 'd' : 'l'})"/>` : ''}${x < 99.9 ? `<rect x="${(x - 0.15).toFixed(2)}" y="0" width=".3" height="6" fill="#fff"/>` : ''}`;
  }).join('')}<rect x="0" y="0" width="100" height="6" fill="none" stroke="#8a8473" stroke-width=".3"/></svg>`;
}
const html = (s: string) => el('div', { html: s });
const coverBar = (s: Shares, name: string) => barSvg(COVERS.map((c) => ({ v: s.m2[c.id], fill: c.fill, mark: c.id === 'arbres' ? 'dots' as const : c.unknown ? 'lines' as const : undefined })), `${name} : ${wordsOf(s)}`);

export interface GroundAnalysis extends Analysis { withKey(b: Blob | null): Promise<Blob | null> }

export function createGround(o: AnalysisOptions): GroundAnalysis {
  const { frame } = o;
  const reader = createReader();
  let closed = false;
  let on = false;
  let busy = false;
  let failed = '';
  let got: Loaded | null = null;
  let around: ContextData | null = null;
  let pick = -1;
  let trees: TreeData | null | 'failed' = null;
  let under: Under | null | 'asked' | 'failed' = null;
  let entered: Entered = { ...NOTHING };

  const shell = createShell(o, { id: 'sol', stop, read });
  const body = el('div', { class: 'an' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Sol et plantes'), body);
  const dataNow = (): GroundData | null => got && {
    when: got.editions[pick].when, now: got.editions[pick].now, one: got.counted.dates[pick], second: got.editions[pick].now ? got.counted.second : null,
    bores: under && typeof under === 'object' ? under.bores : [],
  };

  async function start(): Promise<void> {
    if (!on) { on = true; o.onStart(); }
    failed = '';
    if (!got) {
      if (busy) return;
      busy = true;
      draw();
      try {
        const [a, b] = await Promise.all([reader.load(frame, shell.parcel, o.dossier.parcel.codeInsee), fetchContext(frame, { x0: -REACH, y0: -REACH, x1: REACH, y1: REACH }, 0)]);
        [got, around] = [a, b];
        pick = a.editions.length - 1;
        // The newest photographs only: an older date is not the site of today.
        keepProof(o.dossier.parcel.id, 'sol', a.editions[pick].now ? proofOf(a.editions[pick].when, a.counted.dates[pick].shares) : []);
      } catch (e) { failed = `Couverture du sol non récupérée : ${(e as Error).message}.`; }
      busy = false;
      if (closed || !on) return;
      if (got && !trees) {
        void loadTrees(frame, lonLat(frame, { x0: -REACH, y0: -REACH, x1: REACH, y1: REACH })).then((t) => { trees = t; }, () => { trees = 'failed'; }).then(() => { if (!closed && on) draw(); });
      }
    }
    paint();
  }
  function paint(): void {
    const g = o.now().site?.ground;
    if (on && got && !g) failed = 'La maquette n’a pas encore son terrain : réessayez dans un instant.';
    const d = dataNow();
    // Water is one of the colours of this map: not drawn twice.
    if (on && d && g) shell.show({ map: soil, data: d, at: got!.at, around: around && { ...around, water: { ...around.water, items: [] } as ContextData['water'] }, warn: WARN }, g);
    draw();
  }

  function read(p: Pt): string | null {
    const d = dataNow();
    if (!d) return null;
    const near = d.bores.findIndex((b) => Math.hypot(b.at[0] - p[0], b.at[1] - p[1]) < 5);
    if (near >= 0) return `S${near + 1} · ${boreText(d.bores[near])}`;
    const hit = COVERS.find((c) => { const a = d.one.areas[c.id]; return a && odd(p, [a.ring, ...a.holes]); });
    if (!hit) return null;
    const right = d.one.shares.autour?.right[hit.id];
    return `${hit.label}, photos de ${d.when}${right ? ` (nom juste ${right} fois sur 100, d’après l’IGN)` : ''}${inAny(p, shell.parcel) ? ' · sur la parcelle' : ''}`;
  }

  // --- the project -----------------------------------------------------------
  const hasProject = () => { const n = o.now(); return n.blocks.length > 0 || n.models.length > 0; };
  function plan(): Plan {
    const land = shell.parcel.flatMap((p) => [p.ring, ...p.holes]);
    const area = pathsArea(land);
    const n = o.now();
    // Overhangs shade and shelter the ground: they count as covered, and the text says so. What passes the limit is not on this ground.
    const rings = [...n.blocks.flatMap((b) => [b.outline, ...b.holes]), ...n.models.flatMap((m) => m.rings)];
    const covered = rings.length ? Math.max(0, unionArea(rings) - areaOutsideAll(rings, land)) : 0;
    return planOf(area, covered, entered);
  }

  // --- panel -----------------------------------------------------------------
  const boreText = (b: Under['bores'][number]) => `${b.kind}${b.depth ? ` de ${fr(b.depth)} m` : ''}${b.year ? `, ${b.year}` : ', date non renseignée'}, à ${fr(b.away)} m du centre de la parcelle${b.water !== null ? `. Eau à ${fr(b.water, 1)} m de profondeur${b.waterYear ? ` en ${b.waterYear}` : ' le jour du relevé, date non renseignée'}` : ''}`;
  const zoneBlock = (name: string, s: Shares | null, why: string) => el('div', { class: 'an-bar' }, el('strong', {}, `${name}${s ? ` · ${fr(s.area)} m²` : ''}`),
    s ? html(coverBar(s, name)) : el('p', { class: 'srcline' }, why), s ? el('span', { class: 'an-words' }, wordsOf(s)) : null);

  function change(): HTMLElement | null {
    if (!got || got.editions.length < 2) return null;
    const all = got.editions.map((e, k) => ({ e, s: got!.counted.dates[k].shares.autour })).filter((x): x is { e: typeof x.e; s: Shares } => !!x.s);
    if (all.length < 2) return null;
    const [first, last] = [all[0], all[all.length - 1]];
    const part = (s: Shares, id: CoverId) => (100 * s.m2[id]) / s.area;
    const moved = COVERS.filter((c) => !c.unknown && Math.abs(part(last.s, c.id) - part(first.s, c.id)) >= SAME);
    return el('details', {}, el('summary', {}, 'Avant et aujourd’hui, à 200 m autour'),
      ...all.map(({ e, s }) => zoneBlock(e.when, s, '')),
      el('p', {}, moved.length ? `Entre ${first.e.when} et ${last.e.when}, écart de ${SAME} points ou plus : ${moved.map((c) => `${c.short} de ${pct(first.s.m2[c.id], first.s.area)} à ${pct(last.s.m2[c.id], last.s.area)}`).join(' ; ')}. À vérifier sur les photos aériennes.`
        : `Entre ${first.e.when} et ${last.e.when}, aucun écart de ${SAME} points ou plus. Les petits écarts viennent autant de la lecture des photos que du terrain : ce ne sont pas des changements prouvés.`));
  }

  function projectBox(): HTMLElement | null {
    if (!hasProject()) return el('p', { class: 'srcline' }, 'Dessinez un volume pour comparer la parcelle d’aujourd’hui et celle du projet.');
    const p = plan();
    const last = got!.editions[got!.editions.length - 1];
    const now = got!.counted.dates[got!.editions.length - 1].shares.parcelle;
    const out = el('div', { class: 'an' });
    const show = () => {
      const q = planOf(p.area, p.built, entered);
      const e = q.entered;
      const words = [`emprise du projet ${pct(q.built, q.area)}`, ...FIELDS.filter((f) => f.on === 'libre' && e[f.id] > 0).map((f) => `${f.label.toLowerCase()} ${pct(e[f.id], q.area)}`), ...(q.left > 0.5 ? [`sol libre non décrit ${pct(q.left, q.area)}`] : [])].join(' · ');
      clear(out);
      if (q.wrong) return out.append(el('p', { class: 'missing', role: 'alert' }, q.wrong));
      out.append(el('div', { class: 'an-bar' }, el('strong', {}, `Avec le projet · ${fr(q.area)} m²`),
        html(barSvg([{ v: q.built, fill: '#2f5170' }, ...FIELDS.filter((f) => f.on === 'libre').map((f) => ({ v: e[f.id], fill: ENTRY[f.id] })), { v: q.left, fill: '#ede9de', mark: 'lines' }], words)),
        el('span', { class: 'an-words' }, words + (e.toit > 0 ? `. Toit planté : ${fr(e.toit)} m² sur ${fr(q.built)} m² d’emprise.` : ''))));
    };
    show();
    return el('div', { class: 'an' }, el('strong', {}, 'La parcelle : aujourd’hui et avec le projet'),
      zoneBlock(last.now ? `Aujourd’hui (photos de ${last.when})` : `Photos de ${last.when}, pas les plus récentes`, now, 'Non lue sur la parcelle.'), out,
      el('p', { class: 'srcline' }, `Emprise du projet : ${fr(p.built)} m², mesurée sur votre volume, porte-à-faux compris. Le modèle ne connaît ni les cours ni les toits plantés : écrivez vos surfaces.`),
      ...FIELDS.map((f) => {
        const box: HTMLInputElement = el('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: 0, step: 5, id: `an-${f.id}`, value: String(entered[f.id]) });
        box.addEventListener('input', () => { entered = { ...entered, [f.id]: Math.max(0, Number(box.value) || 0) }; if (box.isConnected) show(); else draw(); });
        return el('label', { class: 'an-field', for: `an-${f.id}` }, `${f.label} `, box, ' m²');
      }),
      el('p', { class: 'srcline' }, 'Surfaces saisies par vous, non vérifiées. Ce n’est ni l’emprise au sol ni la pleine terre au sens du PLU. Elles ne sont pas enregistrées avec le projet.'));
  }

  function underBox(): HTMLElement {
    const ask = () => { under = 'asked'; draw(); void loadUnder(frame).then((u) => { under = u; }, () => { under = 'failed'; }).then(() => { if (!closed && on) paint(); }); };
    const box = el('details', {}, el('summary', {}, 'Sous le sol : sondages du BRGM'));
    if (under) box.open = true;
    if (!under) box.append(el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: ask }, 'Chercher les sondages à moins de 300 m')));
    else if (under === 'asked') box.append(el('p', { role: 'status' }, 'BRGM : chargement…'));
    else if (under === 'failed') box.append(el('div', { class: 'missing' }, 'Sondages non récupérés : le BRGM ne répond pas. ', el('button', { class: 'btn', type: 'button', onclick: ask }, 'Réessayer')));
    else {
      const u = under;
      box.append(
        el('p', {}, u.count ? `${fr(u.count)} ouvrage${u.count > 1 ? 's' : ''} déclaré${u.count > 1 ? 's' : ''} à moins de 300 m. ${u.count > u.bores.length ? 'Les plus proches :' : ''}` : 'Aucun ouvrage déclaré à moins de 300 m. Cela ne dit rien du sol.'),
        u.bores.length ? el('p', {}, 'Pour lire une fiche, cherchez sa référence sur le portail ', el('a', { href: PORTAL, target: '_blank', rel: 'noopener' }, 'InfoTerre'), '.') : '',
        u.bores.length ? el('table', { class: 'an-table an-said' }, ...u.bores.map((b, i) => el('tr', {}, el('th', { scope: 'row' }, `S${i + 1}`), el('td', {}, `${boreText(b)}. Référence ${b.ref}${b.log ? ', avec coupe du sol' : ''}.`)))) : '',
        ...(u.rock ? [el('p', {}, `Grande famille de roches de la région, carte au 1/1 000 000 : ${u.rock.toLowerCase()}. À cette échelle, elle ne décrit pas le sol de la parcelle.`)] : []),
        el('p', {}, 'Infiltration : non déterminée. Aucune carte du BRGM ne la donne pour une parcelle ; seul un essai sur place la mesure. Le niveau d’eau d’un jour n’est pas celui d’aujourd’hui.'),
        el('p', {}, `Source : ${UNDER_SOURCE}`));
    }
    return box;
  }

  function treeLine(): HTMLElement {
    if (!trees) return el('p', { class: 'srcline', role: 'status' }, 'Arbres recensés : chargement…');
    if (trees === 'failed') return el('p', { class: 'srcline' }, 'Arbres recensés : non récupérés.');
    const all = trees.trees.filter((t) => Math.hypot(...t.at) <= REACH);
    const here = all.filter((t) => inAny(t.at, shell.parcel)).length;
    return el('details', {}, el('summary', {}, `Arbres recensés : ${here} sur la parcelle, ${fr(all.length)} à moins de 200 m`), el('p', {}, sourceText(trees)), el('p', {}, 'Les arbres privés manquent presque toujours : zéro ne veut pas dire « pas d’arbre ».'));
  }

  function draw(): void {
    // Drawn again while a figure is being typed: the cursor must stay in its field.
    const held = body.contains(document.activeElement) ? document.activeElement!.id : '';
    fill();
    if (held) document.getElementById(held)?.focus();
  }
  function fill(): void {
    clear(body);
    if (!on) {
      body.append(el('p', { class: 'srcline' }, 'Ce qui couvre le sol : bâti, sol revêtu, plantes, arbres. Sur la parcelle, l’îlot et 200 m autour.'),
        el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Montrer le sol et les plantes')));
      return;
    }
    if (busy) body.append(el('p', { class: 'srcline', role: 'status' }, 'Couverture du sol : chargement et comptage…'));
    if (failed) body.append(el('div', { class: 'missing', role: 'alert' }, `${failed} `, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Réessayer')));
    if (got) {
      const { shares } = got.counted.dates[pick];
      const e = got.editions[pick];
      body.append(
        el('div', { class: 'an-row', role: 'group', 'aria-label': 'Date des photos' }, el('span', { class: 'muted' }, 'Photos de'), ...got.editions.map((x, k) => el('button', { class: `chip${k === pick ? ' on' : ''}`, type: 'button', 'aria-pressed': String(k === pick), onclick: () => { pick = k; paint(); } }, x.when))),
        ...(got.lost.length ? [el('p', { class: 'srcline' }, `Non récupéré : photos de ${got.lost.join(', ')}.`)] : []),
        ...ZONES.map((z) => zoneBlock(z.name, shares[z.id], z.id === 'ilot' ? (got!.streets ? 'Îlot plus grand que le carré de 400 m, ou non fermé par des rues : non compté.' : 'Rues non récupérées : îlot non déterminé.') : 'Carte incomplète ici : non compté.')),
        treeLine(), change() ?? '', projectBox() ?? '', underBox(),
        el('details', {}, el('summary', {}, 'Précision et limites'), ...(shares.autour ? [el('p', {}, RIGHT(shares.autour))] : []),
          ...(e.now && shares.autour ? secondText(shares.autour, got.counted.second.autour).map((s) => el('p', {}, `Autre source, à 200 m autour. ${s}`)) : []),
          ...(shares.parcelle && shares.parcelle.area < 1000 ? [el('p', {}, 'Petite parcelle : les contours de la carte sont justes à 1 m près environ, les parts y sont donc peu sûres.')] : []),
          el('p', {}, 'Îlot : le sol entouré par les chaussées, trottoirs compris.'), ...NOTES.map((n) => el('p', {}, n))),
      );
    }
    body.append(el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer de la maquette')));
  }
  function stop(): void {
    if (!on) return;
    on = false;
    failed = '';
    shell.hide();
    draw();
  }
  draw();

  let wait = 0;
  return Object.assign({
    id: 'sol', title: 'Sol et plantes', root, stop,
    refresh(): void {
      if (!on || !got) return;
      clearTimeout(wait);
      // The map of the ground does not move with the project: only its shape on the model and the figures of the parcel.
      wait = window.setTimeout(() => { if (!closed && on) paint(); }, 400);
    },
    withKey: shell.keyed,
    dispose(): void { closed = true; stop(); clearTimeout(wait); reader.stop(); shell.dispose(); root.remove(); },
  }, { /** For browser tests. */ state: () => ({ on, busy, failed, pick, editions: got?.editions.map((e) => e.when), counted: got?.counted, plan: got && hasProject() ? plan() : null, under, sheet: shell.sheet(), read, start }) });
}

const odd = ([x, y]: Pt, rings: Pt[][]): boolean => {
  let isIn = false;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [a, b] = [r[i], r[(i + 1) % r.length]];
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) isIn = !isIn;
  }
  return isIn;
};
