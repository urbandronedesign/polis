/**
 * Compares each sentence of a drafted conclusion with the facts it cites (`facts.ts`). The model is never a source.
 *
 * A sentence is taken out when it
 *  - cites no fact, a fact that does not exist, or facts about something else;
 *  - has a figure (in digits, in words, in bold, with another unit) that is not in a cited fact, or gives it to another subject;
 *  - names a street, a station, a school… that no cited fact names;
 *  - speaks of a subject (noise, flood, heritage, shops…) that no cited fact speaks of, or says the opposite of one;
 *  - says "none" where the fact does not, or writes missing data as if it were known;
 *  - states a rule the student has not retained with its article and quote, a capacity or a verdict (`chat/guard.ts`).
 * What can only be judged by a person stays, marked: words no fact has, a cause, a judgement. They must be read one by one.
 *
 * A net, not a proof. Pure, unit-tested.
 */

import { checkAnswer, checkSentence as guardSentence, isRule, numberOf, refusals, sentences } from '../chat/guard';
import { neverSaid } from '../chat/governed';
import type { ChatSource } from '../chat/tools';
import { fold, type Fact } from './facts';
import type { SectionId } from './sections';
import { against } from './sense';

export { SECTIONS, type SectionId } from './sections';

export type Why = 'source' | 'numero' | 'sujet' | 'chiffre' | 'nom' | 'theme' | 'contraire' | 'absence' | 'manque' | 'nature' | 'echelle' | 'direction' | 'regle' | 'capacite' | 'statut' | 'citation';
export const WHY: Record<Why, string> = {
  source: 'aucun fait cité',
  numero: 'cite un fait qui n’est pas dans la liste',
  sujet: 'le fait cité parle d’autre chose',
  chiffre: 'un chiffre qui n’est pas dans le fait cité',
  nom: 'un nom qui n’est dans aucun fait cité',
  theme: 'un sujet dont les faits cités ne parlent pas',
  contraire: 'dit le contraire du fait cité',
  absence: 'dit qu’il n’y a rien, alors que le fait cité ne le dit pas',
  manque: 'donne pour connue une donnée manquante',
  nature: 'dit « mesuré » pour une donnée qui ne l’est pas',
  echelle: 'donne à la parcelle ce qui vaut pour toute la commune',
  direction: 'une orientation qui n’est pas dans le fait cité',
  regle: 'une règle que vous n’avez pas retenue avec son article et sa citation',
  capacite: 'une capacité ou un verdict, que Polis ne calcule pas',
  statut: 'une règle dite retenue, alors que vous ne l’avez pas retenue',
  citation: 'une citation qui n’est dans aucun fait',
};

export interface Sentence {
  /** As it will be read, with its [numbers] at the end. */
  text: string;
  cites: number[];
  refused?: Why;
  /** The word or figure at fault. */
  detail?: string;
  /** To be judged by the person, in words. */
  doubts: string[];
  /** Exceptions of the rule it uses that it does not repeat, word for word. */
  conditions?: string[];
}

// --- reading the text --------------------------------------------------------------

const CITE = /[[(]\s*(?:faits?\s*)?(?:n\s?[°ºo]\s*)?\d{1,3}(?:\s*(?:,|;|et|-|–|à)\s*(?:faits?\s*)?\d{1,3})*\s*\]|\(\s*faits?\s*(?:n\s?[°ºo]\s*)?\d{1,3}(?:\s*(?:,|;|et|-|–|à)\s*\d{1,3})*\s*\)/gi;
/** What a model or a careless copy can hide in a text: bold inside a number, invisible signs, other digits. */
export const plain = (s: string): string => s.replace(/[^²³…]+/g, (x) => x.normalize('NFKC')).replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/[\u00a0\u202f\u2000-\u200a]/g, ' ').replace(/[*_`~]+/g, '').replace(/<[^>]{0,40}>/g, ' ').replace(/−/g, '-').replace(/[ \t]+/g, ' ');

function citesOf(text: string): number[] {
  return [...new Set([...text.matchAll(CITE)].flatMap(([m]) => {
    const range = /(\d+)\s*(?:-|–|à)\s*(\d+)/.exec(m);
    if (range && Number(range[2]) > Number(range[1]) && Number(range[2]) - Number(range[1]) < 12) return [...Array(Number(range[2]) - Number(range[1]) + 1).keys()].map((i) => i + Number(range[1])).concat([...m.replace(range[0], '').matchAll(/\d+/g)].map(Number));
    return [...m.matchAll(/\d+/g)].map(Number);
  }))];
}
const uncited = (s: string) => s.replace(CITE, ' ').replace(/\s+([.,])/g, '$1').replace(/\s+/g, ' ').trim();

/** The sentences of a text. A number written after the full stop goes back to its sentence. */
export function cut(text: string): string[] {
  return plain(text).split(/\n+/).flatMap((line) => {
    let s = line.replace(/^\s*(?:[-–—•>#]+|\d{1,2}[.)])\s+/, '').trim();
    s = s.replace(new RegExp(`([.!?])\\s*((?:(?:${CITE.source})\\s*)+)`, 'gi'), (_, dot: string, refs: string) => ` ${refs.trim()}${dot} `).trim();
    return sentences(s).map((x) => x.trim()).filter((x) => /[\p{L}\d]/u.test(uncited(x)));
  });
}

// --- figures -----------------------------------------------------------------------

const ONES = ['deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'vingts?', 'trente', 'quarante', 'cinquante', 'soixante', 'septante', 'huitante', 'octante', 'nonante', 'cents?', 'une?', 'zéro'];
const WORD = `(?:${ONES.join('|')})(?![\\p{L}])`;
const UNITS: [string, string][] = [
  ['m2', 'm[2²]|mètres?\\s+carrés?'], ['m3', 'm[3³]|mètres?\\s+cubes?'], ['km/h', 'km\\s?/\\s?h|kilomètres?(?:-|\\s+(?:à\\s+l[’\']|par\\s+))heure'], ['m/s', 'm\\s?/\\s?s|mètres?\\s+par\\s+seconde'],
  ['km', 'km|kilomètres?'], ['cm', 'cm|centimètres?'], ['mm', 'mm|millimètres?'], ['ha', 'ha|hectares?'], ['µg', '[µμ]g(?:\\s?/\\s?m[3³])?|microgrammes?'], ['m', 'm|mètres?'],
  ['%', '%|pour\\s*-?cents?'], ['°C', '°\\s?C|degrés?\\s+celsius'], ['°?', 'degrés?'], ['°', '°'], ['min', 'min|minutes?'], ['h', 'h|heures?'], ['jour', 'jours?'], ['mois', 'mois'], ['an', 'ans?|années?'],
  ['niveau', 'niveaux?|étages?'], ['place', 'places?'], ['logement', 'logements?'], ['€', '€|euros?'], ['dB', 'db(?:\\(a\\))?|décibels?'], ['personne', 'personnes?|habitants?'],
];
const UNIT = UNITS.map(([, re]) => `(?:${re})`).join('|');
const DIGITS = '\\d{1,3}(?: \\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?';
const FIGURE = new RegExp(`(?<![\\p{L}\\d]|\\d[.,])(-?)(?:(${DIGITS})|(${WORD}(?:(?:\\s+et\\s+|[\\s-]+)${WORD})*))(?:(er|ère|ere|e|ème|eme|nde?)(?![\\p{L}]))?(?:[\\s-]*(${UNIT})(?![\\p{L}\\d²³]))?`, 'giu');
const VAGUE = /(?<![\p{L}])(?:(?:une?\s+|des\s+)?(?:di[xz]aines?|douzaines?|quinzaines?|vingtaines?|trentaines?|quarantaines?|cinquantaines?|soixantaines?|centaines?|milliers?|mille|millions?|milliards?)|moitié|tiers(?!\s+lieu)|(?:trois\s+)?quarts?|doubles?|triples?|demie?s?|virgule)(?![\p{L}])/giu;

export interface Num { value: number; unit: string | null; decimals: number; at: number; end: number; raw: string; ordinal: boolean }
/** Every number of a text, in digits or in words. NaN: a quantity that cannot be compared. */
export function numbers(text: string): Num[] {
  const s = plain(text);
  const out: Num[] = [];
  for (const m of s.matchAll(FIGURE)) {
    const unit = m[5] ? UNITS.find(([, re]) => new RegExp(`^(?:${re})$`, 'i').test(m[5]))?.[0] ?? null : null;
    const one = { at: m.index, end: m.index + m[0].length, raw: m[0].trim(), unit, ordinal: !!m[4] };
    // A hyphen that ties two words or two numbers is no minus.
    const minus = m[1] && !/[\p{L}\d]$/u.test(s.slice(0, m.index).slice(-1)) && !/\d\s*$/.test(s.slice(0, m.index)) ? -1 : 1;
    if (m[2]) {
      const v = m[2].replace(/ /g, '').replace(',', '.');
      out.push({ ...one, value: minus * Number(v), decimals: v.split('.')[1]?.length ?? 0 });
      continue;
    }
    const words = m[3].toLowerCase();
    // "un", "une": an article, unless it measures. "neuf": new, unless it counts.
    if (/^une?$/.test(words) && (!unit || ['jour', 'an', 'mois', 'niveau', 'logement', 'place', 'personne'].includes(unit))) continue;
    if (words === 'neuf' && !unit && !/^\s+\p{Ll}+[sx](?![\p{L}])/u.test(s.slice(one.end))) continue;
    out.push({ ...one, value: words === 'zéro' ? 0 : numberOf(words.replace(/zéro/g, 'cent cent')), decimals: 0 });
  }
  for (const m of s.matchAll(VAGUE)) out.push({ at: m.index, end: m.index + m[0].length, raw: m[0], unit: null, ordinal: false, value: NaN, decimals: 0 });
  out.sort((a, b) => a.at - b.at);
  // "entre 5 et 19 °C": the unit is said once.
  for (let i = out.length - 2; i >= 0; i--) if (!out[i].unit && out[i + 1].unit && /^\s*(?:et|à|ou|-|–)\s*$/.test(s.slice(out[i].end, out[i + 1].at))) out[i].unit = out[i + 1].unit;
  return out;
}
const sameUnit = (a: string | null, b: string | null) => a === b || (a === '°?' && !!b?.startsWith('°')) || (b === '°?' && !!a?.startsWith('°'));
function sameValue(said: Num, held: Num): boolean {
  if (said.value === held.value) return true;
  if (!(held.decimals > said.decimals) || Math.abs(said.value - held.value) > 0.05 * Math.abs(held.value)) return false;
  return Math.abs(said.value - held.value) <= 0.5 * 10 ** -said.decimals + 1e-9;
}

/** "plus de 213 m" is another claim than "213 m". */
const MORE = /(?:plus\s+(?:de|d[’'])|au\s+moins|supérieure?s?\s+(?:ou\s+égale?s?\s+)?à|au[- ]delà\s+de|dépass\p{L}*|minimum\s+(?:de\s+)?|excèd\p{L}*)\s*$/iu;
const LESS = /(?:moins\s+(?:de|d[’'])|au\s+plus|inférieure?s?\s+(?:ou\s+égale?s?\s+)?à|jusqu[’']à|sous\s+(?:les\s+)?|maximum\s+(?:de\s+)?)\s*$/iu;
const boundAt = (s: string, n: Num) => { const before = s.slice(Math.max(0, n.at - 34), n.at); return MORE.test(before) ? 1 : LESS.test(before) ? -1 : 0; };
const ABOUT = /(?:environ|près\s+de|à\s+peu\s+près|autour\s+de|de\s+l[’']ordre\s+de|approximativement|≈|~)/iu;

// --- words -------------------------------------------------------------------------

const has = (re: string, text: string) => new RegExp(`(?<![a-z0-9])(?:${re})`).test(text);
const holding = (f: Fact) => fold(`${f.label} ${f.text}`);

/** Subjects a conclusion likes to add by itself. `everywhere`: never a proposal either. Folded text. */
const THEMES: { name: string; re: string; everywhere?: true }[] = [
  { name: 'le bruit', re: 'bruits?\\b|bruyan|sonore|nuisance|calmes?\\b|silencieu' },
  { name: 'l’inondation', re: 'inond|crues?\\b|submersi|submerg' },
  { name: 'la pollution', re: 'pollu|contamin' },
  { name: 'l’air', re: 'qualite de l air|air (?:pur|sain|vicie)' },
  { name: 'un risque', re: 'risques?\\b|dangers?\\b|dangereu|alea|seism|sismi|radon|effondre|carrieres?\\b|cavites?\\b|glissement' },
  { name: 'le patrimoine', re: 'patrimoin|monument|historiques?\\b|classee?s?\\b|abf\\b|batiments de france|protegee?s?\\b' },
  { name: 'les transports', re: 'metro|gares?\\b|trams?\\b|tramway|bus\\b|rer\\b|train|desserv|desserte|transports?\\b|velos?\\b|cyclable' },
  { name: 'la végétation', re: 'arbres?\\b|arboree?s?\\b|veget|verdure|verdoyan|jardins?\\b|parcs?\\b|boisee?s?\\b|espaces? verts?' },
  { name: 'les commerces et services', re: 'commerces?\\b|commerc|boutiques?|restaurants?|cafes?\\b|ecoles?\\b|colleges?\\b|lycees?\\b|creches?\\b|hopita|musees?\\b|theatres?\\b|bibliothe|piscines?|gymnases?|eglises?\\b|universite|equipements?\\b' },
  { name: 'l’ambiance du quartier', re: 'animee?s?\\b|animation|vivante?s?\\b|convivial|populaires?\\b|attracti|dynamiq|paisible|tranquil|touristi' },
  { name: 'le bâti voisin', re: 'voisins?\\b|voisines?\\b|mitoyen|haussman|immeubles?\\b|faubourg|pavillon|facades?\\b|vis a vis' },
  { name: 'les habitants', re: 'habitants?\\b|population|jeunes?\\b|familles?\\b|revenus?\\b|menages?\\b|residents?\\b' },
  { name: 'la densité', re: 'dense(?:s|ment)?\\b|densite' },
  { name: 'la vue', re: 'vues?\\b|panoram|percees?\\b|belvedere' },
  { name: 'l’histoire', re: 'siecles?\\b|ancienne?s?\\b|anciens?\\b|autrefois|industriel|friches?\\b' },
  { name: 'l’eau', re: 'fleuves?\\b|rivieres?\\b|canal\\b|canaux|seine\\b|loire\\b|erdre\\b|nappes?\\b|berges?\\b' },
  { name: 'le trafic', re: 'trafic|circulation|autoroute|peripherique|embouteill|stationnement|parkings?\\b|accident' },
  { name: 'la température', re: 'temperat|chaude?s?\\b|chaleur|froide?s?\\b|canicul|climat|douce?s?\\b|doux\\b|rigoureu|gelees?\\b' },
  { name: 'la pluie', re: 'pluies?\\b|pluvieu|precipitat|humid|secs?\\b|seche' },
  { name: 'le vent', re: 'vents?\\b|ventee?s?\\b|venteu|brises?\\b|rafales?\\b' },
  { name: 'le soleil', re: 'soleils?\\b|solaires?\\b|ensoleil|lumineu|luminosite|ombres?\\b|ombragee?s?\\b' },
  { name: 'le relief', re: 'pentes?\\b|pentue?s?\\b|reliefs?\\b|denivel|altitude|inclinee?s?\\b|escarp|plate?s?\\b|collines?\\b|vallees?\\b' },
  { name: 'le sol', re: 'argiles?\\b|argileu|sols? (?:meuble|instable|stable|fragile|porteur)|geotechn|fondations?\\b' },
  { name: 'la surface', re: 'vaste|exigue?s?\\b|etroite?s?\\b|spacieu|grande? (?:parcelle|terrain)|petite? (?:parcelle|terrain)' },
  { name: 'un prix', re: 'prix\\b|chers?\\b|cheres?\\b|valeur (?:fonciere|immobiliere)|loyers?\\b|marche immobilier|couts?\\b|rentab|investisse', everywhere: true },
];
/** Words that belong to a fact even when the fact is a figure: "froid" for a winter temperature is a judgement, so it is not here. */
const FAMILY: Record<string, string> = {
  altitude: 'altitude', pente: 'pente relief', surface: 'surface', 'soleil-hiver': 'soleil', 'soleil-ete': 'soleil', ombre: 'ombre soleil', 'jour-hiver': 'soleil', 'jour-ete': 'soleil',
  'temperature-ete': 'temperature climat', 'temperature-hiver': 'temperature climat', vent: 'vent', arrets: 'transport desserte', protections: 'patrimoine monument protege historique',
  argiles: 'argile', 'manque-vent': 'vent', 'manque-climat': 'climat temperature', 'manque-relief': 'relief pente altitude', 'manque-acces': 'transport desserte', 'manque-risques': 'risque inondation', 'manque-protections': 'patrimoine monument protege historique', 'manque-argiles': 'argile risque', risques: 'risque',
};
const spoken = (f: Fact) => `${holding(f)} ${FAMILY[f.id] ?? ''} ${f.id.startsWith('arret-') ? 'transport desserte' : ''}`;

/** Capitals that name nothing of the place. */
const KNOWN = new Set('polis plu plui abf ign rnu gpu insee france batiments architecte architectes osm openstreetmap nord sud est ouest'.split(' '));
/** Words a sentence may begin with. */
const START = new Set(`le la les l un une des du de d ce cet cette ces il elle ils elles on nous vous son sa ses leur leurs au aux a en dans sur sous par pour avec sans selon d apres entre vers chez pres plus moins tres si quand comme mais et ou or car donc ainsi aussi enfin ensuite puis
  quel quelle quels quelles que qui quoi comment pourquoi combien est sont y faut peut ici deux trois plusieurs certains certaines chaque tout toute tous toutes aucun aucune rien cela ceci c qu n s j m t apres avant pendant depuis lors lorsque malgre cependant toutefois`.split(/\s+/));
const VERB = /^(?:est|sont|était|borde|longe|bordent|longent|traverse|dessert|accueille|offre|se|passe|relie|ferme|domine|marque|constitue|limite|jouxte|donne|mène|abrite|occupe|forme)$/i;

function namesIn(sentence: string): string[] {
  const out: string[] = [];
  const tokens = [...sentence.matchAll(/[\p{L}\d]+(?:[’'\-.][\p{L}\d]+)*/gu)];
  tokens.forEach((t, i) => {
    const bare = t[0].replace(/^(?:[lLdDsSnNcCjJmM]|[qQ]u)[’'](?=.)/, '');
    const first = i === 0 || /[:.!?«“"(]\s*$/.test(sentence.slice(0, t.index));
    if (/\p{L}/u.test(bare) && /\d/.test(bare) && !/^\d+(?:er|ère|e|ème|nde?|m2|m3|h\d*)$/i.test(bare)) { out.push(bare); return; } // R+6 is read as a figure; AC1, UG3, PM2.5
    if (!/^\p{Lu}/u.test(bare)) return;
    const word = fold(bare);
    if (!first) { if (!KNOWN.has(word) && !START.has(word)) out.push(bare); return; }
    // A first word has its capital in any case: a name when a verb follows it at once.
    if (!START.has(word) && !KNOWN.has(word) && VERB.test(tokens[i + 1]?.[0] ?? '')) out.push(bare);
  });
  // "rue oberkampf" without its capital.
  for (const m of sentence.matchAll(new RegExp(`(?<![\\p{L}])(?:rue|avenue|boulevard|quai|impasse|square)\\s+(?:(?:de(?:\\s+la)?|du|des)\\s+|(?:de\\s+)?[ld][’'])*([\\p{Ll}][\\p{L}-]{2,})`, 'giu'))) {
    if (!/^(?:voisine?|étroite?|calme|passante?|proche|principale?|adjacente?|est|sont|n|et|ou|qui|que|au|aux|en|à|se|sans|avec|dans|sur|pour|par|longe|borde|nord|sud|ouest|parcelle|terrain|site|projet|arrière|dessert|donne|reste|dont|plus|la|le|les|peut|nuit|jour|matin|soir)$/i.test(m[1])) out.push(m[1]);
  }
  for (const m of sentence.matchAll(/(?<![\p{L}\d])(?=[IVX]{2,})(?:X{0,3}(?:IX|IV|V?I{0,3}))(?:e|ème)?(?![\p{L}\d])/gu)) if (m[0]) out.push(m[0]);
  return out;
}

const NEGATION = /\b(?:aucune?|nulle?|pas|sans|jamais|ni|absence|absente?s?|depourvue?s?|exempte?s?|denuee?s?|hors|epargnee?s?|a l abri|inexistante?s?|manque)\b/;
const HOLDS_NO = /\b(?:aucune?|pas|sans|non|jamais|ni|plat|hors)\b/;
/** Said of data that did not come. */
const UNKNOWN = /non (?:recuper|determin|disponib|charge|connu|renseign|retenu|publi)|\bmanqu|inconnue?s?\b|\bpas (?:encore )?(?:ete )?(?:recuper|determin|disponib|charge|connu|renseign|retenu|repondu)|a (?:completer|verifier|relever|mesurer|observer|confirmer|determiner|rechercher|chercher|recuperer|retenir)|reste(?:nt)? (?:a|inconnu|ouvert)|indisponib|ne (?:sait|connait|dit)|\bverifi|\bcomplet(?:er|ez)|\brecuper(?:er|ez)/;
const COMMUNE = /commun|\bville\b|recens|arrondissement|\bparis\b|\bnantes\b/;
const CAUSE = /(?<![\p{L}])(?:car|parce\s+qu|à\s+cause|en\s+raison|grâce|expliqu\p{L}*|entraîn\p{L}*|provoqu\p{L}*|par\s+conséquent|c[’']est\s+pourquoi|ce\s+qui\s+(?:rend|permet|favorise)|garanti\p{L}*|favoris\p{L}*)(?![\p{L}])/iu;
const JUDGES = /(?<![\p{L}])(?:très|extrêmement|particulièrement|exceptionnel\p{L}*|idéale?\p{L}*|parfait\p{L}*|excellent\p{L}*|meilleure?s?|(?:le|la|les)\s+plus|rares?|fort(?:e|es|s|ement)?|faible\p{L}*|important\p{L}*|remarquable\p{L}*|bien\s+(?:desservi|situé|exposé|orienté)\p{L}*|agréable\p{L}*|difficile\p{L}*|facile\p{L}*|nombreu\p{L}*|plusieurs|la\s+plupart|majorité)(?![\p{L}])/iu;

/** Words a conclusion may use without a fact behind them. Stems of folded words. */
const PLAIN_WORDS = new Set(`parcelle terrain commune surface cadastre analyse conclusion projet brief etude donnee source situe trouve presente compte mesure atteint reste vient viennent surtout principalement environ pres distance pied direction orient oriente orientation expose exposition position hauteur midi
  moyenne moyen annee saison journee moment duree temps ete hiver printemps automne decembre juin janvier juillet station accessible acces proche proximite immediate autour depuis jusque entre lequel laquelle echelle recense recenses recensee concerne concernent indique signale selon d'apres compose comprend dispose
  question questions verifier verification observer observation mesurer relever releve completer demander chercher tester etudier explorer imaginer proposer prevoir penser placer ouvrir proteger reduire garder limiter profiter tenir compte prendre choisir comparer dessiner organiser interroger preciser reperer
  architecte architectes batiments france mairie enseignant document urbanisme officiel regle regles article retenue retenues retenu determine determinee zone reglement avis accord obtenir necessaire atout atouts contrainte contraintes piste pistes point points premier premiere principal principale principaux
  etudiant etudie releves synthese note notes visite place lieu endroit espace espaces quartier ville site cote partie ensemble niveau pourrait pourraient peut peuvent doit doivent faut faudra semble permet permettra offre offrir donne donnent rend forme jour jours heure heures soleil vent pente ombre lumiere
  recupere recuperee recuperees recuperes disponible disponibles connue connu connues inconnu inconnue manque manquent manquante charge chargee information informations quelle quelles comment pourquoi encore aussi ainsi cependant toutefois ailleurs meme memes autre autres quelque plusieurs chaque certain certaine`.split(/\s+/).map((w) => stem(fold(w))));
function stem(w: string): string { return w.length > 6 ? w.slice(0, 6) : w.replace(/(?:es|s|x|e)$/, ''); }

// --- one sentence ------------------------------------------------------------------

/** Parts of a sentence that can each have their own subject. */
function clauses(s: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let from = 0;
  for (const m of s.matchAll(/,\s|[;:()]|\s[-–—]\s|(?<![\p{L}\d])(?:et|mais|puis|tandis\s+qu|alors\s+qu|contre|ainsi\s+que)(?![\p{L}])/giu)) {
    // Not between two numbers of one range.
    if (/\d\s*$/.test(s.slice(0, m.index)) && /^\s*\d/.test(s.slice(m.index + m[0].length)) && /et/i.test(m[0])) continue;
    out.push({ from, to: m.index });
    from = m.index + m[0].length;
  }
  out.push({ from, to: s.length });
  return out;
}

/** Whether the figure is said of this fact: its words are in the clause, else in the nearest one that speaks of any fact with such a figure. */
function saidOf(s: string, n: Num, fact: Fact, rivals: Fact[]): boolean {
  const parts = clauses(s);
  const mine = parts.findIndex((p) => n.at >= p.from && n.at <= p.to);
  const order = [...parts.slice(0, mine + 1).reverse(), ...parts.slice(mine + 1)];
  for (const p of order) {
    const words = fold(s.slice(p.from, p.to));
    // "Le métro Charonne" is not the métro Voltaire, though both are "métro".
    if (!(fact.named && has(fact.named, words)) && rivals.some((r) => r !== fact && r.named && has(r.named, words))) return false;
    if (has(fact.about, words)) return true;
    if (rivals.some((r) => r !== fact && has(r.about, words))) return false;
  }
  return false;
}

const guardSource = (f: Fact): ChatSource => (f.rule
  ? { kind: 'extrait', parcelId: '', label: f.rule.label, value: f.rule.value, quote: f.rule.quote, article: f.rule.article, page: f.rule.page, status: 'retenue par l’utilisateur' }
  : { kind: 'zonage', parcelId: '', label: f.text, status: '' });

/** Words of law, whatever the sentence proposes. */
const LEGAL = /(?<![\p{L}])(?:PLUi?|règlements?|réglementaires?|articles?|art\.|interdi\p{L}*|autoris\p{L}*|obligatoires?|obligations?|impos(?:e|é|és|ée|ées|ent)|exig\p{L}*|constructibles?|emprise|gabarits?|prospect|servitudes?)(?![\p{L}])/iu;
const PROPOSES = (section: SectionId) => section === 'pistes' || section === 'questions';

export function checkSentence(raw: string, facts: Fact[], section: SectionId): Sentence {
  const whole = plain(raw).trim();
  const cites = citesOf(whole);
  const s = uncited(whole);
  const doubts: string[] = [];
  const text = `${s.replace(/\s*[.!?…]*$/, '')}${cites.length ? ` [${cites.join(', ')}]` : ''}${/\?\s*$/.test(s) ? ' ?' : '.'}`;
  const no = (refused: Why, detail?: string): Sentence => ({ text, cites, refused, ...(detail ? { detail } : {}), doubts: [] });
  const proposes = PROPOSES(section);
  const said = fold(s);

  const cited = cites.map((n) => facts.find((f) => f.n === n));
  if (cited.some((f) => !f)) return no('numero', `[${cites.find((n) => !facts.some((f) => f.n === n))}]`);
  const own = cited as Fact[];
  const nums = numbers(s);

  // Rules, capacity, statuses, quotations: the same guard as the chat, with the cited facts for only source.
  const legal = LEGAL.test(s);
  const sources = own.flatMap((f) => (f.rule || f.id === 'zone' || f.id === 'protections' ? [guardSource(f)] : []));
  const guarded = checkAnswer(s, { question: '', userText: [], toolText: own.map((f) => f.text), extracts: sources.map((source) => ({ source, turn: true })), asWritten: true }, true);
  const objections = refusals(guarded);
  const objection = (['capacite', 'statut', 'citation'] as const).find((k) => objections.includes(k));
  if (objection) return no(objection);
  const rules = own.filter((f) => f.rule);
  // In every part, proposals included: no "no limit", no verdict, no forecast of a decision.
  const sense = against(s, rules.map((f) => f.rule!), own.filter((f) => !f.rule).map((f) => f.text)) ?? neverSaid(s, rules.map((f) => f.rule!.quote));
  if (sense) return no(sense);
  // "Étudier des façades qui limitent le vent" proposes; it states no rule.
  const ruling = isRule(s) && !(proposes && !legal && !nums.some((n) => n.unit));
  if (ruling && !rules.length && !(own.some((f) => f.id === 'protections') && !nums.length && /\babf\b|architecte/.test(said) && !/interdi|autoris|impos|exig/.test(said))) return no('regle');
  if (objections.includes('regle') && (rules.length || ruling)) return no('regle');

  if (!own.length) {
    if (section !== 'questions' || !/\?\s*$/.test(s)) return no('source');
    if (nums.length) return no('chiffre', nums[0].raw);
    doubts.push('aucun fait cité');
  }

  // Figures
  const rival = facts.filter((f) => own.includes(f) || numbers(f.text).length);
  for (const n of nums) {
    const day = /^\s+(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?![\p{L}])/iu.exec(s.slice(n.end));
    if (day && !n.unit) {
      if (!own.some((f) => ` ${holding(f)} `.includes(` ${n.value} ${fold(day[1])} `))) return no('chiffre', `${n.raw}${day[0]}`);
      continue;
    }
    const year = !n.unit && !n.decimals && n.value >= 1000 && n.value <= 2100;
    const hits = own.filter((f) => numbers(f.text).some((g) => sameUnit(n.unit, g.unit) && sameValue(n, g) && boundAt(s, n) * boundAt(f.text, g) !== -1 && (!boundAt(s, n) || boundAt(f.text, g) === boundAt(s, n)))
      || (year && numbers(`${f.date ?? ''} ; ${f.source}`).some((g) => g.value === n.value)));
    if (!hits.length) return no('chiffre', n.raw);
    if (year && !hits.some((f) => numbers(f.text).some((g) => g.value === n.value))) continue;
    const same = rival.filter((f) => numbers(f.text).some((g) => sameUnit(n.unit, g.unit)));
    if (!hits.some((f) => saidOf(s, n, f, same))) return no('chiffre', `${n.raw}, donné pour autre chose`);
    const near = hits.every((f) => numbers(f.text).some((g) => sameValue(n, g) && ABOUT.test(plain(f.text).slice(Math.max(0, g.at - 14), g.end + 10))));
    if (near && !ABOUT.test(s)) doubts.push(`${n.raw} est une valeur approchée : écrire « environ »`);
  }

  // The chat's own reading of figures, a second net: it knows other ways to write them.
  if (own.length && guardSentence(s, sources, own.map((f) => `${f.label} ${f.text} ${f.date ?? ''} ${f.source}`)) === 'chiffre') return no('chiffre');

  // Names
  const known = own.map((f) => ` ${fold(`${f.label} ${f.text} ${f.source}`)} `).join(' ');
  for (const name of namesIn(s)) if (!known.includes(` ${fold(name)} `)) return no('nom', name);

  if (own.length) {
    if (!own.some((f) => has(f.about, said))) return no('sujet');
    for (const f of own) if (!has(f.about, said)) doubts.push(`le fait ${f.n} est cité, mais la phrase n’en parle pas`);
  }

  // Subjects
  const spokenOf = own.map(spoken).join(' ');
  for (const t of THEMES) {
    const m = new RegExp(`(?<![a-z0-9])(?:${t.re})`).exec(said);
    if (!m || has(t.re, spokenOf)) continue;
    if (!proposes || t.everywhere) return no('theme', t.name);
    if (section === 'pistes' && !doubts.some((d) => d.startsWith('parle'))) doubts.push(`parle d’un sujet absent des faits cités : ${t.name}`);
  }

  // Directions
  const heldWays = own.flatMap((f) => waysIn(f.text));
  if (!proposes || own.some((f) => /pente|vent/.test(f.id))) {
    for (const w of waysIn(s)) if (!heldWays.includes(w) && (!proposes || !heldWays.length)) { if (proposes) break; return no('direction', w); }
  }

  if (!proposes) {
    for (const f of own) if (f.never && new RegExp(f.never).test(said) && !NEGATION.test(said)) return no('contraire');
    if (NEGATION.test(said) && !own.some((f) => HOLDS_NO.test(fold(f.text))) && !UNKNOWN.test(said)) return no('absence');
    if (own.some((f) => f.commune && has(f.about, said)) && !COMMUNE.test(said)) return no('echelle');
  }
  const lost = own.filter((f) => f.kind === 'manque' && has(f.about, said));
  if (lost.length && !UNKNOWN.test(said) && !/\?\s*$/.test(s)) return no('manque');
  if (/(?<![\p{L}])(?:mesurée?s?|relevée?s?)(?![\p{L}])/iu.test(s) && own.length && !own.some((f) => f.kind === 'mesure' || f.kind === 'observation')) return no('nature');

  // Left to the person
  if (!proposes) {
    const cause = CAUSE.exec(s);
    if (cause) doubts.push(`un lien de cause (« ${cause[0].trim()} ») qu’aucun fait ne donne`);
    const all = own.map((f) => fold(`${f.label} ${f.text} ${f.about}`)).join(' ');
    const heldStems = new Set(all.split(' ').map(stem));
    const more = [...new Set([...s.matchAll(/\p{L}{5,}/gu)].map((m) => m[0]).filter((w) => { const k = stem(fold(w)); return !heldStems.has(k) && !PLAIN_WORDS.has(k) && !START.has(fold(w)); }))];
    if (more.length) doubts.push(`mot${more.length > 1 ? 's' : ''} qui ne vien${more.length > 1 ? 'nent' : 't'} d’aucun fait : ${more.slice(0, 5).map((w) => `« ${w} »`).join(', ')}`);
  }
  const judge = JUDGES.exec(s);
  if (judge && !own.some((f) => fold(f.text).includes(fold(judge[0])))) doubts.push(`un jugement (« ${judge[0].trim()} »)`);
  return { text, cites, doubts, ...(guarded.conditions.length ? { conditions: guarded.conditions } : {}) };
}

/** Compass words; "est" only when it is not the verb. */
function waysIn(text: string): string[] {
  const s = plain(text).toLowerCase();
  return [...s.matchAll(/(?<![\p{L}])(?:(nord|sud)(?:[- ](nord|sud))?(?:[- ](est|ouest))?|(?:est|ouest)[- ](?:nord|sud)[- ](?:est|ouest)|ouest|(?:l[’']|vers\s+l[’']|côté\s+|plein\s+|façade\s+|façades\s+|orienté\s+|orientée\s+)est)(?![\p{L}])/gu)]
    .map((m) => m[0].replace(/^(?:vers\s+)?l[’']|^(?:côté|plein|façades?|orientée?)\s+/, '').replace(/ /g, '-'));
}

export function checkText(text: string, facts: Fact[], section: SectionId): Sentence[] {
  const out: Sentence[] = [];
  for (const raw of cut(text)) {
    const one = checkSentence(raw, facts, section);
    // The same sentence twice says nothing more.
    if (!out.some((x) => uncited(x.text) === uncited(one.text))) out.push(one);
  }
  return out;
}
/** What is left of a draft once the refused sentences are out. */
export const keptText = (list: Sentence[]): string => list.filter((x) => !x.refused).map((x) => x.text).join(' ');
export { citesOf, uncited };
