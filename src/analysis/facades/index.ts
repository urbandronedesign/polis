/** « Soleil sur les façades » and « Soleil sur les toits »: asks, shows and says. The calculation is in engine.ts, away from the page. */

import type { Analysis, CreateAnalysis } from '../contract';
import { dayText, LOWEST, PERIODS, type PeriodId } from '../../simulation/days';
import { el } from '../../ui/dom';
import { HALF } from '../../volume/site3d';
import type { Cells } from './cells';
import { classIn, scaleFor, valueOf, type View } from './classes';
import type { Job, Leaves, Measure, Subject } from './engine';
import { chips, createTip, createTrees, fr, keyed, redraw, watchView } from './kit';
import { createCells3D, rimOf } from './layer';
import { clearLight, measuredLight, type Light } from './light';
import { aroundOf, counted, drawnOf, sideOf, the, treesFor, WITHIN, type Options } from './site';
import { earthKey } from '../../simulation/earth';
import { basisOf, dropResult, keepResult, releaseResult, type Basis } from './offer';
import type { Answer, Ask, Sent, SentLayer } from './worker';
import type { Who } from './world';

export type { Options, Trees } from './site';

const VIEWS: [View, string][] = [['avec', 'Avec le projet'], ['actuel', 'Aujourd’hui'], ['ecart', 'Ce que le projet change']];
const LEAVES: [Leaves, string][] = [['date', 'Selon la date'], ['avec', 'En feuilles'], ['sans', 'Sans feuilles']];
const WHOSE: Record<Who, string> = { projet: 'du projet', voisin: 'd’un voisin', parcelle: 'd’un bâtiment de la parcelle' };
const IDLE = 300;

function createFaces(o: Options, subject: Subject): Analysis & { withKey(b: Blob | null): Promise<Blob | null>; state(): unknown } {
  const walls = subject === 'murs';
  const id = walls ? 'facades' : 'toits';
  const title = walls ? 'Soleil sur les façades' : 'Soleil sur les toits';
  const [lon, lat] = o.frame.toLonLat([0, 0]);
  const year = new Date().getFullYear();
  const DAYS: [string, string][] = [[`${year}-12-21`, '21 décembre'], [`${year}-03-20`, '20 mars'], [`${year}-06-21`, '21 juin']];

  let on = false;
  let closed = false;
  let measure: Measure = walls ? 'jour' : 'rayonnement';
  let day = DAYS[1][0];
  let period: PeriodId = 'annee';
  let leaves: Leaves = 'date';
  let clouds = true;
  let view: View = 'avec';
  let light: Light | null = null;
  let status = '';
  let failed = '';

  const layer = createCells3D(o.stage, id);
  const tip = createTip(o.stage.host);
  const trees = createTrees(o, () => { if (closed || !on) return; ask(); });

  // --- calculation -------------------------------------------------------------
  let worker: Worker | null = null;
  let [siteSent, drawnSent] = ['', ''];
  let siteRef: unknown = null;
  let siteCount = 0;
  let turn = 0;
  let job: Job | null = null;
  let last: Sent | null = null;
  let timer = 0;
  let asked = 0;
  const times: { coarse: number; fine: number; calc: number[] } = { coarse: 0, fine: 0, calc: [] };
  /** Cells already received: sent once by the worker. */
  const cells = new Map<string, Cells>();

  const post = (a: Ask) => {
    if (!worker) {
      const w = worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Answer>) => { if (!closed && w === worker) heard(data); };
      w.onerror = () => { if (w !== worker) return; halt(); wipe(); failed = 'Calcul interrompu par le navigateur.'; draw(); };
    }
    worker.postMessage(a);
  };
  function halt(): void {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    siteSent = drawnSent = '';
    cells.clear();
    turn++;
    status = '';
  }
  /** Sends what has changed since the last time. Null while the site is not there; true when something was sent. */
  function sync(): boolean | null {
    const n = o.now();
    if (!n.site) return null;
    if (n.site !== siteRef) { siteRef = n.site; siteCount++; }
    const site = JSON.stringify([siteCount, n.showExisting, trees.version, n.site.neighbours.filter((b) => b.roof).length, n.site.ground ? 0 : n.baseZ]);
    const drawn = JSON.stringify([n.baseZ, n.blocks, n.models, earthKey(n.finished)]);
    if (site === siteSent && drawn === drawnSent) return false;
    const all = treesFor(o, trees.got);
    if (site !== siteSent) { cells.clear(); post({ type: 'site', site: aroundOf(o, n, all) }); }
    post({ type: 'project', project: drawnOf(o, n, all) });
    [siteSent, drawnSent] = [site, drawn];
    return true;
  }
  function ask(): void {
    clearTimeout(timer);
    if (!on || closed) return;
    failed = '';
    trees.ask();
    const mine = ++turn;
    if (!o.now().site) { status = 'En attente des bâtiments voisins et du terrain (IGN)…'; return draw(); }
    if (measure === 'rayonnement') {
      if (!clouds) {
        light = clearLight(lon, lat, o.now().baseZ);
        if (told?.measure === 'rayonnement' && shownClouds) wipe();
      } else {
        status = 'Météo des cinq dernières années : chargement…';
        // Colours of another sky must not stay under this one's title.
        light = null;
        if (last && !shownClouds) wipe();
        draw();
        const at = { lon, lat, alt: o.now().site!.ground ? o.now().baseZ : null, codeInsee: o.dossier.parcel.codeInsee };
        measuredLight(at).then((l) => { if (mine !== turn || closed) return; light = l; send(); }, (e: Error) => {
          if (mine !== turn || closed) return;
          status = '';
          failed = `Météo non récupérée (${e.message}). Choisissez « Ciel sans nuage », ou réessayez.`;
          wipe();
          draw();
        });
        return;
      }
    }
    send();
  }
  let shownClouds = true;
  /** What the calculation under way was asked on. */
  let basis: Basis | null = null;
  function send(): void {
    if (sync() === null) return;
    job = { id: ++turn, subject, measure, day, period, leaves, sky: measure === 'rayonnement' ? light!.sky : null };
    asked = performance.now();
    shownClouds = clouds;
    status = 'Calcul…';
    basis = basisOf(o.now());
    dropResult(id);
    post({ type: 'job', job });
    draw();
  }
  function heard(a: Answer): void {
    if (a.type === 'error') { if (a.id === turn || !a.id) { status = ''; failed = `Calcul non abouti (${a.text}).`; wipe(); draw(); } return; }
    const r = a.result;
    for (const l of r.layers) if (l.cells) cells.set(l.key, l.cells);
    for (const k of cells.keys()) if (k.startsWith('projet') && !r.layers.some((l) => l.key === k)) cells.delete(k);
    if (!on || r.id !== turn) return;
    last = r;
    told = job;
    times[r.coarse ? 'coarse' : 'fine'] = Math.round(performance.now() - asked);
    times.calc[+!r.coarse] = Math.round(r.ms);
    status = r.coarse ? 'Première réponse, à gros traits : le détail arrive…' : '';
    if (!r.coarse) offer();
    find();
    paint();
    draw();
  }

  // --- on the model --------------------------------------------------------------
  /** The question the colours answer: while another is calculated, title and classes stay those of what is seen. */
  let told: Job | null = null;
  const seen = () => told ?? { subject, measure, period, day, leaves };
  const scale = (v: View = view) => scaleFor(seen(), v);
  /** Roofs are told as a share of the best plane; the walls in their own unit. */
  const unit = () => (walls ? 1 : 100 / (last?.best?.value || 1));
  const at = (l: SentLayer, i: number, v: View = view) => valueOf(l, v, i, unit());
  function paint(): void {
    if (!on || !last) return;
    const s = scale();
    layer.show(new Map(last.layers.flatMap((l) => {
      const c = cells.get(l.key);
      return c && !(view !== 'avec' && l.who === 'projet') ? [[l.who, { tri: c.tri, of: c.of, colour: (i: number) => { const v = at(l, i); return Number.isNaN(v) ? null : s.colours[classIn(s, v)]; } }] as const] : [];
    })));
    mark();
  }
  function wipe(): void { last = told = null; found = null; layer.hide(); tip.say(null); }

  // --- one wall ------------------------------------------------------------------
  /** Kept as a place, not a number: the next calculation numbers its cells anew. */
  let spot: { who: Who; p: number[]; n: number[] } | null = null;
  let found: { l: SentLayer; c: Cells; cell: number; face: number } | null = null;
  function find(): void {
    found = null;
    const l = spot && last?.layers.find((x) => x.who === spot!.who);
    const c = l && cells.get(l.key);
    if (!spot || !l || !c) return;
    let [best, cell] = [6, -1];
    for (let i = 0; i < c.area.length; i++) {
      const j = 3 * i;
      if (c.nrm[j] * spot.n[0] + c.nrm[j + 1] * spot.n[1] + c.nrm[j + 2] * spot.n[2] < 0.98) continue;
      const d = Math.hypot(c.pos[j] - spot.p[0], c.pos[j + 1] - spot.p[1], c.pos[j + 2] - spot.p[2]);
      if (d < best) [best, cell] = [d, i];
    }
    if (cell >= 0) found = { l, c, cell, face: c.face[cell] };
  }
  function mark(): void {
    layer.outline(found && !(view !== 'avec' && found.l.who === 'projet') ? rimOf(found.c.tri, found.c.of, (i) => found!.c.face[i] === found!.face) : null);
  }
  const mean = (l: SentLayer, c: Cells, v: View, keep: (i: number) => boolean): { value: number; area: number } => {
    let [sum, area] = [0, 0];
    for (let i = 0; i < c.area.length; i++) if (keep(i)) { const x = at(l, i, v); if (!Number.isNaN(x)) { sum += x * c.area[i]; area += c.area[i]; } }
    return { value: area ? sum / area : NaN, area };
  };
  /** Both states over the same cells, or a wall that the project covers in part would seem to gain light. */
  const pair = (l: SentLayer, c: Cells, keep: (i: number) => boolean) => {
    const both = (i: number) => keep(i) && !Number.isNaN(at(l, i, 'ecart'));
    const [now, old] = [mean(l, c, 'avec', both), mean(l, c, 'actuel', both)];
    return now.area ? { now, old } : { now: mean(l, c, 'avec', keep), old: mean(l, c, 'actuel', keep) };
  };
  const gapText = (v: number, digits: number): string => (Number.isNaN(v) ? '—' : Number(v.toFixed(digits)) === 0 ? '0' : `${v > 0 ? '−' : '+'}${fr(Math.abs(v), digits)}`);
  function cellText(l: SentLayer, c: Cells, i: number): string {
    const s = scale();
    const v = at(l, i);
    const band = c.faces[c.face[i]].bands[c.band[i]]?.name;
    const said = view === 'ecart' ? (Number(v.toFixed(s.digits)) ? `${fr(Math.abs(v), s.digits)} ${s.unit} ${v > 0 ? 'en moins' : 'en plus'}` : 'sans changement') : `${fr(v, s.digits)} ${s.unit}`;
    return band ? `${said} · ${band}` : said;
  }
  function reading(): HTMLElement {
    if (!found) return el('p', { class: 'srcline' }, `Touchez ou cliquez ${walls ? 'un mur pour lire ses étages' : 'un toit coloré pour le lire'}.`);
    const { l, c, cell, face } = found;
    const f = c.faces[face];
    const s = scale('avec');
    const forget = el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: () => { spot = found = null; mark(); draw(); } }, 'Oublier'));
    const mine = (i: number) => c.face[i] === face;
    if (!walls) {
      const { now, old } = pair(l, c, mine);
      const tilt = Math.round((Math.acos(Math.min(1, f.n[2])) * 180) / Math.PI);
      const line = (name: string, m: typeof now) => el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, `${fr(m.value)} %`), el('td', {}, fr(Math.round(m.value / unit() / 10) * 10)));
      return el('div', { class: 'an-read', role: 'status' }, el('h4', {}, `Toit ${WHOSE[l.who]} : ${tilt < 5 ? 'plat' : `pente ${tilt}°, vers ${the(sideOf(f.n[0], f.n[1]))}`}, ${fr(now.area || old.area)} m²`),
        el('table', { class: 'an-table' }, el('thead', {}, el('tr', {}, ...['Moyenne du pan', 'du meilleur', 'kWh/m² par an'].map((h) => el('th', { scope: 'col' }, h)))),
          el('tbody', {}, Number.isNaN(now.value) ? null : line('Avec le projet', now), l.who === 'projet' ? null : line('Aujourd’hui', old))), forget);
    }
    const rows = f.bands.map((b, k) => ({ b, k, ...pair(l, c, (i) => mine(i) && c.band[i] === k), any: c.band.some((x, i) => x === k && mine(i)) })).filter((r) => r.any).reverse();
    const both = l.who !== 'projet';
    return el('div', { class: 'an-read', role: 'status' }, el('h4', {}, `Façade ${sideOf(f.n[0], f.n[1])} ${WHOSE[l.who]}, ${fr(f.length)} m de long`),
      el('table', { class: 'an-table' }, el('thead', {}, el('tr', {}, ...[both ? 'Hauteur' : 'Étage', ...(both ? ['aujourd’hui', 'avec projet', 'change'] : [s.unit])].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...rows.map((r) => el('tr', { class: c.band[cell] === r.k ? 'on' : '' }, el('th', { scope: 'row' }, r.b.name),
          ...(both ? [el('td', {}, Number.isNaN(r.old.value) ? 'couvert' : fr(r.old.value, s.digits)), el('td', {}, Number.isNaN(r.now.value) ? 'couvert' : fr(r.now.value, s.digits)), el('td', {}, gapText(r.old.value - r.now.value, s.digits))] : [el('td', {}, fr(r.now.value, s.digits))]))))),
      el('p', { class: 'srcline' }, `En ${s.unit}, moyenne de chaque ${both ? 'tranche de 3 m : les étages réels des voisins ne sont pas connus' : 'étage'}. Fenêtres non connues.`), forget);
  }

  // --- words -----------------------------------------------------------------------
  const when = () => { const q = seen(); return q.measure === 'jour' ? dayText(q.day) : q.measure === 'ciel' ? 'toute la voûte du ciel, sans date' : PERIODS.find((p) => p.id === q.period)!.name.toLowerCase(); };
  /** The effect on the neighbours, in square metres. Null when none of theirs is read. */
  function effect(): string | null {
    const s = scale('ecart');
    const l = last?.layers.find((x) => x.who === 'voisin');
    const c = l && cells.get(l.key);
    let [less, more, all] = [0, 0, 0];
    const limit = -s.from[1];
    if (l && c) for (let i = 0; i < c.area.length; i++) { const v = at(l, i, 'ecart'); if (Number.isNaN(v)) continue; all += c.area[i]; if (v >= limit) less += c.area[i]; else if (v < -limit) more += c.area[i]; }
    if (!all) return null;
    const least = s.unit === 'h' ? '15 min' : `${fr(limit)} ${s.unit}`;
    const part = (m2: number) => (m2 <= 0 ? 'aucun m²' : m2 < 10 ? 'moins de 10 m²' : `environ ${fr(Math.round(m2 / 10) * 10)} m²`);
    return `${walls ? 'Façades voisines' : 'Toits voisins'} qui perdent ${least} ou plus : ${part(less)}. Qui en gagnent : ${part(more)}. Lu à moins de ${WITHIN} m de la parcelle, ${fr(Math.round(all / 10) * 10)} m² en tout, sans ${walls ? 'les murs' : 'les toits'} que le projet recouvre.`;
  }
  /** For the document: one sentence, its source and its limits. The same whatever view is on the model. */
  function offer(): void {
    const own = last?.layers.find((x) => x.who === 'projet');
    const c = own && cells.get(own.key);
    if (!last || !basis) return;
    const s = scale('avec');
    const q = seen();
    const value = (v: number) => `${fr(v, s.digits)} ${s.unit}`;
    const said: string[] = [];
    if (own && c) {
      const all = mean(own, c, 'avec', () => true);
      if (!Number.isNaN(all.value)) {
        said.push(`${walls ? 'Façades' : 'Toits'} du projet : ${value(all.value)}${walls ? '' : ' de la lumière du meilleur plan possible ici'} en moyenne`);
        if (!walls) said.push(`soit environ ${fr(Math.round(all.value / unit() / 10) * 10)} kWh/m² par an`);
        else {
          let best: { side: string; value: number } | null = null;
          c.faces.forEach((f, k) => { const m = mean(own, c, 'avec', (i) => c.face[i] === k); if (!Number.isNaN(m.value) && m.area >= 5 && (!best || m.value > best.value)) best = { side: sideOf(f.n[0], f.n[1]), value: m.value }; });
          const top = best as { side: string; value: number } | null;
          if (top) said.push(`la plus forte vers ${the(top.side)}, ${value(top.value)}`);
        }
      }
    }
    const gap = effect();
    if (!said.length && !gap) return;
    const what = q.measure === 'ciel' ? 'part de ciel vue depuis les murs' : q.measure === 'rayonnement' ? 'énergie solaire reçue' : `heures de soleil possibles, ciel sans nuage${q.measure === 'saison' ? ', par jour en moyenne' : ''}`;
    keepResult(o, basis, {
      id, title,
      text: `${what[0].toUpperCase()}${what.slice(1)} (${when()}). ${said.length ? `${said.join(', ')}. ` : ''}${gap ?? ''} ${trees.counted ? 'Arbres comptés.' : 'Arbres non comptés.'} ${walls ? 'Valeur du mur : fenêtres non connues, aucune norme vérifiée.' : 'Lumière reçue par le toit, pas une production d’électricité.'}`,
      source: `Calcul de Polis. Bâtiments : IGN BD TOPO ; toits et terrain : IGN LiDAR HD ou RGE ALTI.${q.measure === 'rayonnement' && light ? ` ${light.words}` : ''}`,
    });
  }
  function facts(): HTMLElement | null {
    if (!last) return null;
    const s = scale();
    if (view === 'ecart') return el('p', { class: 'srcline' }, effect() ?? `Rien à lire sur les ${walls ? 'façades voisines' : 'toits voisins'}.`);
    const rows = last.layers.flatMap((l) => { const c = cells.get(l.key); return c ? [{ l, ...pair(l, c, () => true) }] : []; });
    const name: Record<Who, string> = walls ? { projet: 'Façades du projet', voisin: 'Façades voisines', parcelle: 'Bâtiments de la parcelle' } : { projet: 'Toits du projet', voisin: 'Toits voisins lus', parcelle: 'Toits de la parcelle' };
    return el('table', { class: 'an-table' }, el('thead', {}, el('tr', {}, ...[`Moyennes, ${s.unit}`, 'aujourd’hui', 'avec projet'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...rows.map(({ l, now, old }) => el('tr', {}, el('th', { scope: 'row' }, name[l.who]), el('td', {}, fr(old.value, s.digits)), el('td', {}, fr(now.value, s.digits))))));
  }
  let open = false;
  function notes(): HTMLElement {
    const n = counted(o.now());
    const best = last?.best;
    const lines = [
      `Lu à moins de ${WITHIN} m de la parcelle. Bâtiments et terrain comptés jusqu’à ${HALF} m environ ; plus loin, rien n’est chargé.`,
      ...(measure === 'ciel' ? ['Part de ciel : ce que le mur voit du ciel, chaque partie comptant selon l’angle sous lequel elle l’éclaire. Un mur sans rien devant lui en voit 50 %. Lumière renvoyée par les murs d’en face non comptée.']
        : measure !== 'rayonnement' ? [`« Soleil possible » : ciel sans nuage, soleil à plus de ${LOWEST}° au-dessus de l’horizon. Plus bas, l’ombre vient de bâtiments qui ne sont pas chargés.`]
          : [light?.words ?? '', 'Lumière renvoyée par le sol et par les murs d’en face non comptée : la vraie valeur est plus forte, surtout au nord et dans les cours.']),
      ...(walls ? [
        'Fenêtres, balcons et débords de toit ne sont pas connus : ces valeurs sont celles du mur, pas d’une pièce.',
        'Ce calcul décrit le soleil possible. Il ne vérifie aucune norme, ne dit pas si un logement est assez éclairé et n’indique aucun droit au soleil.',
        'Un mur collé à un autre bâtiment n’est pas lu.',
      ] : [
        `Toits voisins : lus seulement quand leur forme est bien retrouvée dans les hauteurs mesurées par l’IGN (trois quarts du toit au moins à moins de 50 cm). C’est le cas de ${n.sure} bâtiments sur ${n.near} autour. Les autres restent sans couleur : cela ne veut pas dire « sans soleil ».`,
        'Cheminées, lucarnes, édicules et acrotères ne sont pas dessinés : leur ombre manque.',
        best ? `Meilleur plan possible ici : ${fr(Math.round(best.value / 10) * 10)} kWh/m² par an, incliné à ${best.tilt}° vers ${the(sideOf(Math.sin((best.azimuth * Math.PI) / 180), Math.cos((best.azimuth * Math.PI) / 180)))}, sans rien autour.` : '',
        'C’est la lumière reçue par le toit, pas une production d’électricité : panneaux, surface utilisable et raccordement ne sont pas connus.',
      ]),
      `« Aujourd’hui » : ${n.parcel ? 'les bâtiments actuels de la parcelle sont debout' : 'la parcelle est vide'}, sans le projet.`,
      trees.words() + (trees.counted ? ' Selon la date : en feuilles du 1er avril au 14 novembre (hypothèse). Un arbre laisse passer 3 % de la lumière en feuilles, 50 % sans feuilles (Konarska et al., 2014).' : ''),
      ...(n.blocks ? [`${n.blocks} bâtiments sans hauteur connue ne font pas d’ombre.`] : []),
      'Bâtiments : IGN BD TOPO. Toits et terrain : IGN LiDAR HD ou RGE ALTI. Licence Ouverte 2.0.',
    ].filter(Boolean);
    return el('details', { class: 'rule', open, ontoggle: (e) => { open = (e.target as HTMLDetailsElement).open; } }, el('summary', {}, el('span', {}, 'Ce que vaut ce calcul')), ...lines.map((t) => el('p', { class: 'srcline' }, t)));
  }

  // --- controls ----------------------------------------------------------------------
  const body = el('div', { class: 'an' });
  const root = el('section', { class: 'an', 'data-analysis': id }, el('p', { class: 'eyebrow' }, title), body);
  const strip = el('div', { class: 'vw-legend an-legend', hidden: true, role: 'group', 'aria-label': `Légende : ${title}` });
  o.views.append(strip);
  const select = <T extends string>(label: string, all: readonly (readonly [T, string])[], now: T, pick: (v: T) => void) => {
    const s: HTMLSelectElement = el('select', { class: 'inp', id: `an-${id}-${label}`, onchange: () => pick(s.value as T) }, ...all.map(([v, t]) => el('option', { value: v }, t)));
    s.value = now;
    return el('div', { class: 'vw-field' }, el('label', { for: s.id }, label), s);
  };
  const dayBox = el('input', { class: 'inp', id: `an-${id}-jour`, type: 'date', 'aria-label': 'Autre jour', min: '2020-01-01', max: '2035-12-31', onchange: () => { if (/^20[23]\d-\d\d-\d\d$/.test(dayBox.value)) { day = dayBox.value; ask(); } else dayBox.value = day; } });

  function draw(): void {
    if (closed) return;
    if (!on) {
      strip.hidden = true;
      redraw(body, el('p', { class: 'srcline' }, walls ? `Soleil possible, lumière du ciel et énergie reçue, mur par mur et étage par étage, pour le projet et les voisins à moins de ${WITHIN} m.` : 'Lumière reçue par les toits du projet et par les toits voisins bien mesurés, comparée au meilleur plan possible ici.'),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: start }, 'Montrer sur la maquette')));
      return;
    }
    dayBox.value = day;
    const days = chips('Jour', DAYS, day, (d) => { day = d; ask(); });
    days.append(dayBox);
    const leafChoices = measure === 'ciel' ? LEAVES.slice(1) : LEAVES;
    redraw(body,
      walls && chips<Measure>('Mesure', [['jour', 'Soleil, un jour'], ['saison', 'Soleil, une saison'], ['ciel', 'Lumière du ciel'], ['rayonnement', 'Énergie reçue']], measure, (m) => { if (m === measure) return; measure = m; ask(); }),
      measure === 'jour' && days,
      walls && (measure === 'saison' || measure === 'rayonnement') && select('Période', PERIODS.map((p) => [p.id, p.name] as const), period, (p) => { period = p; ask(); }),
      measure === 'rayonnement' && select('Ciel', [['reel', 'Avec les nuages'], ['degage', 'Ciel sans nuage']] as const, clouds ? 'reel' : 'degage', (v) => { clouds = v === 'reel'; ask(); }),
      chips('Montrer', VIEWS, view, (v) => { view = v; tell(); paint(); draw(); }),
      (trees.counted && chips('Arbres', leafChoices, measure === 'ciel' && leaves === 'date' ? 'avec' : leaves, (v) => { leaves = v; ask(); })),
      failed ? el('div', { class: 'missing', role: 'status' }, failed, ' ', el('button', { type: 'button', class: 'btn', onclick: ask }, 'Réessayer')) : el('p', { class: 'srcline', role: 'status', hidden: !status }, status),
      last && facts(), last && reading(), notes(),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: stop }, 'Retirer de la maquette')));
    strip.hidden = !last && !status;
    if (!last) return strip.replaceChildren(el('div', { class: 'an-title' }, el('strong', {}, title), el('span', {}, status)));
    const s = scale();
    const q = seen();
    strip.replaceChildren(
      el('div', { class: 'an-title' }, el('strong', {}, `Calcul de Polis. ${s.title}`), el('span', {}, `${when()} · ${VIEWS.find((v) => v[0] === view)![1].toLowerCase()}${last.coarse ? ' · première réponse, à gros traits' : ''}`)),
      el('ul', { class: 'an-rows' }, ...s.labels.map((t, i) => el('li', {}, el('span', { class: 'an-swatch', style: `background:${s.colours[i]}` }), t))),
      el('button', { type: 'button', class: 'btn an-off', onclick: stop }, 'Retirer'),
      el('p', { class: 'an-foot' }, [
        walls ? 'Valeur du mur : les fenêtres ne sont pas connues. Sans couleur : mur collé à un bâtiment, non lu.' : 'Sans couleur : toit non lu, sa forme n’est pas assez sûre.',
        view === 'actuel' && !o.onState ? 'Le projet reste dessiné mais n’est pas compté.' : '',
        q.measure === 'rayonnement' ? light?.words ?? '' : q.measure === 'ciel' ? '' : 'Ciel sans nuage.',
        trees.counted ? `Arbres comptés${q.leaves === 'date' && q.measure !== 'ciel' ? '' : q.leaves === 'sans' ? ', sans feuilles' : ', en feuilles'}.` : trees.words(), 'Valeurs calculées, non mesurées.',
      ].filter(Boolean).join(' ')));
  }

  let state: 'avec' | 'actuel' = 'avec';
  function tell(): void {
    const next = on && view === 'actuel' ? 'actuel' : 'avec';
    if (next === state) return;
    state = next;
    o.onState?.(next);
  }
  function start(): void {
    if (on) return;
    o.onStart();
    on = true;
    tell();
    ask();
  }
  function stop(): void {
    if (!on) return;
    on = false;
    halt();
    wipe();
    spot = null;
    failed = '';
    tell();
    draw();
  }
  function say(x: number, y: number): { l: SentLayer; c: Cells; cell: number } | null {
    const h = layer.pick(x, y);
    const l = h && last?.layers.find((q) => q.who === h.id);
    const c = l && cells.get(l.key);
    if (!h || !l || !c || Number.isNaN(at(l, h.cell))) { tip.say(null); return null; }
    tip.say(cellText(l, c, h.cell), x, y);
    return { l, c, cell: h.cell };
  }
  const unwatch = watchView(o, {
    active: () => on && !!last,
    out: () => tip.say(null),
    over: say,
    tap(x, y) {
      const hit = say(x, y);
      if (!hit) return;
      const j = 3 * hit.cell;
      spot = { who: hit.l.who, p: [...hit.c.pos.subarray(j, j + 3)], n: [...hit.c.nrm.subarray(j, j + 3)] };
      found = { ...hit, face: hit.c.face[hit.cell] };
      mark();
      draw();
    },
  });

  draw();
  return {
    id, title, root, stop,
    refresh(): void {
      if (!on || closed) return;
      clearTimeout(timer);
      // Drawing moves many times a second: once it rests, the coarse answer comes first.
      timer = window.setTimeout(() => { if (trees.counted) trees.ask(); const sent = sync(); if (sent || (sent === false && !last && !failed && !status.startsWith('Météo'))) ask(); }, IDLE);
    },
    dispose(): void {
      stop();
      closed = true;
      releaseResult(id);
      halt();
      unwatch();
      layer.dispose();
      tip.remove();
      strip.remove();
      root.remove();
    },
    withKey: (b: Blob | null) => keyed(strip, b),
    /** For browser tests. */
    state: () => ({ on, measure, day, period, leaves, view, status, failed, times, coarse: last?.coarse, rays: last?.rays, best: last?.best, layers: last?.layers.map((l) => ({ who: l.who, cells: l.now.length, read: l.now.filter((v) => !Number.isNaN(v)).length })), found: !!found, triangles: layer.size(), trees: trees.got?.trees.length ?? null }),
  };
}

export const createFacades: CreateAnalysis = (o) => createFaces(o, 'murs');
export const createRoofs: CreateAnalysis = (o) => createFaces(o, 'toits');
