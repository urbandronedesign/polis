/** Ground: former quarries, gypsum, cavities and ground-movement plans; clay shrink-swell. */

import { INK, PAPER, type Klass } from '../../classes';
import type { Box, Poly } from '../../geo';
import { NotCovered, theme } from '../../theme';
import type { Pt } from '../../../volume/frame';
import { drawing, features, zones, type Drawn, type Zone } from './brgm';
import {
  blank, BLUE, dots, GEORISQUES, GREEN, INDICATIVE, inside, limit, namesOf, NOTHING, onParcel, ORANGE, paint, RAMP, row, say, veil, type Answer,
} from './common';
import { atPlace, atPoint, codes, type Test } from './eau';
import { beyond, city, communes, envelopes, parisOf, type Envelope } from './others';
import { place, pointGap, share } from './shapes';

/** A cavity or a movement recorded as a point says nothing of its real extent. */
const NEAR = 50;

export interface Spot { at: Pt; what: 'cavite' | 'mouvement'; name: string }
export interface GroundData {
  view: Box; parcel: Poly[]; paris: Poly[]; outside: boolean;
  quarries: Poly[]; gypsum: Poly[]; zones: Zone[]; limits: Envelope[]; spots: Spot[];
}
const PLU = 'du PLU de Paris (2024)';

export function groundAnswer(d: GroundData, test: Test, away: (p: Pt) => number): Answer {
  const out = [
    ...(test(d.quarries) ? [`secteur d’anciennes carrières ${PLU}`] : []),
    ...(test(d.gypsum) ? [`secteur de gypse antéludien ${PLU}`] : []),
    ...namesOf(d.zones.filter((z) => test(z.polys)), 110),
  ];
  const zoned = out.length > 0;
  if (!zoned) for (const name of new Set(d.limits.filter((e) => test(e.polys)).map((e) => e.name))) out.push(`dans le périmètre d’un plan (${name}), zone précise non publiée ici`);
  const near = d.spots.filter((s) => away(s.at) <= NEAR);
  if (near.length) out.push(`${near.length === 1 ? 'un objet recensé' : `${near.length} objets recensés`} à moins de ${NEAR} m (${[...new Set(near.map((s) => s.name))].slice(0, 3).join(', ')})`);
  if (out.length) return { is: 'zone', text: `${out.join(' + ')}. ${zoned ? 'Lire le règlement de cette zone' : 'À vérifier'}` };
  if (test(d.paris)) return { is: 'hors', text: `secteur étudié, hors des secteurs de carrières et de gypse ${PLU}` };
  return { is: 'non-couvert', text: NOTHING };
}

const QUARRY: Klass = { id: 'carrieres', label: 'Anciennes carrières souterraines (Paris)', fill: 'none', hatch: { color: ORANGE, kind: 'diagonal' } };
const GYPSUM: Klass = { id: 'gypse', label: 'Poches de gypse antéludien (Paris)', fill: GREEN, hatch: { color: PAPER, kind: 'dots' } };
const MOVES: Klass = { id: 'plan-sol', label: 'Zone d’un plan « mouvements de terrain » (carrières, glissements, argiles…)', fill: BLUE };
const CAVE: Klass = { id: 'cavite', label: 'Cavité recensée', fill: INK };
const SLIDE: Klass = { id: 'mouvement', label: 'Mouvement de terrain recensé', fill: ORANGE };

const MOVE_NAMES: Record<string, string> = { 1: 'glissement', 2: 'éboulement', 3: 'coulée', 4: 'effondrement ou affaissement', 5: 'érosion de berges' };

const ground = theme<GroundData>({
  id: 'sol-carrieres',
  title: 'Carrières et mouvements de terrain',
  legend: 'Zones réglementées et objets recensés',
  source: `Ville de Paris, PLU (2024), ODbL ; ${GEORISQUES} : zonage des PPR, cavités, mouvements de terrain ; Géoportail de l’Urbanisme : servitudes PM1.`,
  scale: 5000,
  missing: 'Carrières et mouvements de terrain : non récupérés. Cela ne veut pas dire « aucun risque »',
  async load({ frame, view, parcel }) {
    const paris = parisOf(await communes(frame, view));
    const outside = beyond(paris, view);
    const [quarries, gypsum, state, limits, caves, slides] = await Promise.all([
      paris.length ? city('plub_carriere', frame, view) : [],
      paris.length ? city('plub_gypse', frame, view) : [],
      outside ? zones('PPRN_ZONE_MVT', frame, view) : [],
      envelopes(frame, view),
      features('risques', 'CAVITE_LOCALISEE', frame, view),
      features('risques', 'MVT_LOCALISE', frame, view),
    ]);
    const spot = (raw: typeof caves, what: Spot['what'], name: (p: Record<string, unknown>) => string): Spot[] => raw.map((f) => {
      if (f.geometry!.type !== 'Point') throw new Error('réponse inattendue de Géorisques (BRGM)');
      return { at: frame.toLocal(f.geometry!.coordinates as number[]), what, name: name(f.properties) };
    });
    return {
      view, parcel, paris, outside, quarries: quarries.flatMap((z) => z.polys), gypsum: gypsum.flatMap((z) => z.polys),
      zones: state.filter((z) => !z.id.startsWith('75DGPR')),
      limits: limits.filter((e) => e.topic === 'sol' || e.topic === 'inconnu'),
      spots: [
        ...spot(caves, 'cavite', (p) => `cavité : ${String(p.type_cavite || 'type non précisé')}`),
        ...spot(slides, 'mouvement', (p) => MOVE_NAMES[String(p.type_mvt)] ?? 'mouvement de terrain'),
      ],
    };
  },
  draw(d, t) {
    const moves = d.zones.flatMap((z) => z.polys);
    const at = (w: Spot['what']) => d.spots.filter((s) => s.what === w && inside(s.at, d.view)).map((s) => s.at);
    const marks = limit(t, d.limits.flatMap((e) => e.polys));
    return {
      body: veil(paint(t, MOVES, moves) + paint(t, QUARRY, d.quarries) + paint(t, GYPSUM, d.gypsum)) + codes(d.zones, d.view, t) + marks
        + dots(t, CAVE, at('cavite')) + dots(t, SLIDE, at('mouvement')),
      rows: [
        ...(d.paris.length ? [row(QUARRY, share(d.quarries, d.view)), row(GYPSUM, share(d.gypsum, d.view))] : []),
        ...(d.outside ? [row(MOVES, share(moves, d.view))] : []),
        ...(marks ? [row({ id: 'perimetre', label: 'Limite d’un plan (servitude PM1)', fill: INK, unknown: true }, '', 'line')] : []),
        row(CAVE, String(at('cavite').length), 'dot'), row(SLIDE, String(at('mouvement').length), 'dot'),
        ...(d.paris.length ? [blank('Paris, hors de ces secteurs')] : []),
        ...(d.outside ? [blank(`${d.paris.length ? 'Hors Paris : rien' : 'Rien'} de publié ici. Ne veut pas dire « aucun risque »`)] : []),
      ],
      total: onParcel(groundAnswer(d, atPlace(d.parcel), (p) => pointGap(place(d.parcel), p)), d.parcel),
      notes: [
        INDICATIVE,
        'La base nationale des cavités est très incomplète : elle ne montre rien dans le 14e arrondissement, pourtant sous-miné. Zéro point ne prouve rien.',
        ...(d.paris.length ? ['À Paris, consulter l’Inspection générale des carrières.'] : []),
        ...(d.zones.length ? ['Un plan qui traite plusieurs risques, dont l’inondation, apparaît aussi ici.'] : []),
        'Ne remplace pas une étude géotechnique.',
      ],
    };
  },
  read: (d, p) => say(groundAnswer(d, atPoint(p), (q) => Math.hypot(q[0] - p[0], q[1] - p[1]))),
});

// ---- Clay ----

export const CLAY: (Klass & { color: string })[] = [
  { id: 'faible', color: '255,255,153', label: 'Exposition faible', fill: RAMP[0] },
  { id: 'moyen', color: '255,165,0', label: 'Exposition moyenne', fill: RAMP[2] },
  { id: 'fort', color: '255,0,0', label: 'Exposition forte', fill: RAMP[3] },
];
/** The State's layer stops at the limits of Paris: white there is "not mapped", not "low". */
export const CLAY_PARIS = 'Paris n’est pas cartographié par cette source';
const UNMAPPED: Klass = { id: 'paris', label: CLAY_PARIS, fill: 'none', hatch: { color: '#928b79', kind: 'diagonal' } };
export interface ClayData { view: Box; parcel: Poly[]; paris: Poly[]; zones: { level: string; polys: Poly[] }[] }
export function toClay(drawn: Drawn[]): ClayData['zones'] {
  return drawn.map((d) => {
    const c = CLAY.find((x) => x.color === d.color);
    if (!c) throw new Error('niveau d’exposition inconnu dans la réponse de Géorisques');
    return { level: c.id, polys: d.polys };
  });
}
export function clayAnswer(d: ClayData, test: Test): Answer {
  const hit = CLAY.filter((c) => d.zones.some((z) => z.level === c.id && test(z.polys)));
  return hit.length ? { is: 'zone', text: `${hit.map((c) => c.label.toLowerCase()).join(' + ')} au retrait-gonflement des argiles` }
    : { is: 'non-couvert', text: test(d.paris) ? `${CLAY_PARIS}, cela ne veut pas dire aucun risque` : NOTHING };
}
const clay = theme<ClayData>({
  id: 'sol-argiles',
  title: 'Retrait-gonflement des argiles',
  legend: 'Exposition du sol · part de la carte',
  source: `${GEORISQUES} : exposition au retrait-gonflement des argiles, carte de 2026.`,
  scale: 5000,
  missing: 'Argiles : non récupérées. Cela ne veut pas dire « aucun risque »',
  async load({ frame, view, parcel }) {
    const paris = parisOf(await communes(frame, view));
    if (paris.length && !beyond(paris, view)) throw new NotCovered('La carte nationale des argiles s’arrête aux limites de Paris. Pour le sous-sol parisien, voyez « Carrières et mouvements de terrain », et demandez une étude de sol.');
    return { view, parcel, paris, zones: toClay(await drawing('ALEARG_REALISE', frame, view)) };
  },
  draw(d, t) {
    const by = CLAY.map((c) => ({ c, own: d.zones.filter((z) => z.level === c.id).flatMap((z) => z.polys) }));
    return {
      body: veil(by.map(({ c, own }) => paint(t, c, own)).join('') + paint(t, UNMAPPED, d.paris)),
      rows: [...by.map(({ c, own }) => row(c, share(own, d.view))), ...(d.paris.length ? [row(UNMAPPED, share(d.paris, d.view))] : []), blank('Aucune zone publiée ici. Ne veut pas dire « aucun risque »')],
      total: onParcel(clayAnswer(d, atPlace(d.parcel)), d.parcel),
      notes: [
        INDICATIVE,
        'L’argile gonfle quand elle est humide et se rétracte à la sécheresse : les fondations peuvent bouger.',
        'Carte dressée au 1:50 000 : ses limites ne sont pas précises à la parcelle. Une zone blanche peut cacher une lentille d’argile. Seule une étude de sol tranche.',
      ],
    };
  },
  read: (d, p) => say(clayAnswer(d, atPoint(p))),
});

export const maps = [ground, clay];
export const ofGround = { ground, clay };
