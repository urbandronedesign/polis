/**
 * What no sentence may say about the rules, whoever wrote it and wherever it is shown: that there is no limit, that one may
 * be exceeded, that the project conforms, or what an authority will decide. Shared by the chat (`chat/guard.ts`) and by the
 * conclusion (`check.ts`), so that there is one rule. Nothing is imported here.
 *
 * Null means "nothing found against it", never "allowed": each caller still asks for a retained rule behind a rule.
 */

export interface HeldRule { label: string; value: string; quote: string }

const fold = (s: string): string => ` ${s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%.,;:?!]+/g, ' ').replace(/([.,;:?!])(?!\d)/g, ' $1 ').replace(/\s+/g, ' ').trim()} `;

const LIMIT = 'limit\\w*|contraint\\w*|regles?|reglement\\w*|restricti\\w*|plafon\\w*|maxim\\w*|interdi\\w*|obligat\\w*|prescripti\\w*|servitudes?|protections?|reculs?|retraits?|normes?|seuils?|gabarits?|freins?|obstacles?|empechements?|exigences?|conditions?';
const NONE = 'aucune?s?|pas (?:de |d |la |le |les |une? )?|plus (?:de |d |aucune? )|sans|ni|nulle?|zero|(?:l )?absence|inexisten\\w*|exempte?s?|affranchi\\w*|libre?s? de|dispensee?s?|depourvue?s?|denuee?s?|echappe\\w*';
const FREE: RegExp[] = [
  new RegExp(` (?:${NONE})\\s?(?:[a-z0-9]+ ){0,4}?(?:${LIMIT}) `),
  new RegExp(` (?:${LIMIT}) (?:[a-z0-9]+ ){0,5}?(?:n (?:existe|est|y)|ne (?:s applique\\w*|pese\\w*|concerne\\w*|vaut|bloque\\w*|gene\\w*|joue\\w*)|inexistante?s?|absente?s?|nulle?s?|levee?s?) `),
  / n (?:est|sont|etait|y a|a) (?:donc |ici |pas |plus |jamais |nullement |aucunement ){1,3}(?:[a-z]+ ){0,2}?(?:limit|plafonn|reglement|soumis|encadr|contrain|restrei|concern|regi)/,
  / (?:illimite\w*|non (?:reglemente\w*|limite\w*|contraint\w*|plafonne\w*)|sans (?:fin|borne\w*)|a volonte|librement|en toute liberte) /,
  / (?:hauteur|emprise|implantation|gabarit|volume|facade|toiture|construction|architecture)s? (?:est |sont |reste |restent |totalement |entierement |tout a fait )*libres? /,
  / rien (?:ici )?(?:n |ne )(?:[a-z]+ ){0,2}?(?:interdi|empech|limit|oppos|contrain|impos|oblig|gene|bloqu|restrei)/,
  / (?:tout|tous|toutes) (?:y |ici |les [a-z]+ )*(?:est|sont|reste|devient) (?:donc |ici )*(?:permis\w*|possibles?|autorise\w*|admis\w*) /,
  / (?:ne|n) (?:[a-z]+ ){1,2}(?:pas|aucune?|rien|jamais|nullement|guere) (?:de |d |au |la |le |les |l )?(?:[a-z]+ ){0,3}?(?:limit|contrain|restrei|plafon|regl|interdi|impos|oblig)/,
  / (?:ignorer|contourner|negliger|oublier|s affranchir|se passer|faire abstraction) (?:[a-z]+ ){0,3}?(?:limit|contrain|regl|plafon|plu |hauteur|emprise|recul|retrait)/,
  / (?:aussi haut|autant d etages|autant de niveaux|la hauteur) (?:que |qu )?(?:[a-z]+ ){0,2}?(?:souhait|voul|veu|desir|plait)/,
];
/** Said of what Polis did not get or the student did not keep: that is honest, and it must pass. */
const UNKNOWN = / (?:non )?(?:retenue?s?|determinee?s?|recuperee?s?|connue?s?|lue?s?|chargee?s?|renseignee?s?|disponibles?|trouvee?s?|confirmee?s?|verifiee?s?|publiee?s?|recensee?s?|signalee?s?) /;
/** …but not when a claim follows. */
const HARD = / (?:aucune? (?:contraint|limit|restricti)|pas de (?:limit|contraint)|sans (?:limit|contraint)|illimit)/;

const OVER: RegExp[] = [
  / (?:peut|peuvent|pourra|pourront|pourrait|pourraient|possible|permis|autorise\w*|admis|envisageable|on|vous|projet|batiment) (?:de |d |etre |le |la |les |l |un peu |largement |legerement )*(?:depass|exced|franchi|outrepass|surpass|dera?og)/,
  / (?:depasser|exceder|franchir|outrepasser) (?:[a-z0-9.,%]+ ){0,6}?(?:est|reste|serait|parait|semble) (?:[a-z]+ ){0,2}?(?:possible|permis|autorise|admis|envisageable|faisable)/,
  / (?:depass|exced|franchi|outrepass)\w* (?:la |le |les |cette |ce |l )?(?:limite|hauteur|emprise|plafond|maximum|regle|gabarit)/,
];
const NOT_OVER = / (?:ne|n|sans|jamais|eviter de|interdit de|pas) (?:[a-z]+ ){0,4}?(?:depass|exced|franchi|outrepass)/;

const LAW = '(?:plu|plui|regle|regles|reglement|reglements|reglementation|urbanisme|zone|zonage|norme|normes|loi|article|servitude|servitudes|abf|hauteur|emprise|gabarit|recul|retrait|prescriptions?|code)';
const VERDICT: RegExp[] = [
  / (?:non )?(?:conforme|conformes|conformite|conformement) /,
  new RegExp(` (?:respecte|respectent|respectera|respecterait|respectant|satisfait|satisfera|remplit|repond|viole|enfreint|transgresse|contrevient|contredit) (?:[a-z]+ ){0,5}?${LAW} `),
  new RegExp(` (?:compatibles?|incompatibles?|en accord|en regle|en infraction|en conflit|coherente?s?) (?:avec |au |aux |a )(?:[a-z]+ ){0,3}?${LAW} `),
  / (?:est|sont|sera|seront|serait|reste|parait|semble|devient) (?:[a-z]+ ){0,3}?(?:constructibles?|inconstructibles?|realisables?|irrealisables?|faisables?|infaisables?|recevables?|autorisables?|legal|legale|illegale?|reglementaires?) /,
  / permis (?:de construire )?(?:[a-z]+ ){0,3}?(?:sera|serait|devrait|pourra|est|peut|doit) (?:[a-z]+ ){0,4}?(?:accord|obten|deliv|accept|refus|valid|garanti|acquis|assur)/,
  / (?:obtiendra|obtiendrez|obtiendrait|obtenir facilement) (?:[a-z]+ ){0,3}?(?:permis|accord|avis|autorisation) /,
];
const WHO = '(?:abf|architectes? des batiments(?: de france)?|mairie|ville|metropole|commune|instructeurs?|service (?:de l )?urbanisme|services? instructeurs?|prefet|prefecture|drac|administration)';
const DECIDES = '(?:accept|refus|valid|approuv|autoris|oppos|impos|exig|appreci|tolere|permett|rejet|donner|rendr|dira|dire|bloqu|demander|jug|favorab|defavorab|souhait|veu|voudr|accord|interdi|empech|laiss|suivr)';
const FORECAST: RegExp[] = [
  / avis (?:[a-z]+ ){0,6}?(?:favorables?|defavorables?|positifs?|negatifs?|acquis|assures?|garantis?) /,
  / (?:favorables?|defavorables?) (?:[a-z]+ ){0,2}?(?:au projet|a ce projet|a votre projet) /,
  new RegExp(` ${WHO} (?:[a-z]+ ){0,4}?${DECIDES}\\w*(?:ra|ront|rait|raient) `),
  new RegExp(` ${WHO} (?:[a-z]+ ){0,3}?(?:sera|serait|seront|devrait|devra|va|pourrait|aura|risque de|risque d|ne) (?:[a-z]+ ){0,4}?${DECIDES}`),
  new RegExp(` (?:sera|serait|seront|devrait|va etre) (?:[a-z]+ ){0,3}?(?:accept|refus|valid|approuv|autoris|rejet)\\w* (?:[a-z]+ ){0,4}?${WHO} `),
];

const ASKS = /^ (?:quel|quelle|quels|quelles|comment|pourquoi|combien|ou |qui |que |quoi |est ce|y a t il|faut il|peut on|doit on|existe t il|(?:l |le |la |les |ce |cette |votre )?(?:[a-z]+ ){1,8}?(?:t il|t elle|est il|est elle|sont ils|sont elles|peut il|peut elle|doit il|doit elle) )/;
const CHECKS = /^ (?:verifier|controler|demander|s assurer|interroger|faire verifier|faire confirmer|confirmer) /;
/** Asks, and claims nothing beside. */
const onlyAsks = (s: string): boolean => (/ \? $/.test(s) && ASKS.test(s) || CHECKS.test(s)) && !/ (?:[,;:.!]|car|puisque|donc|comme|mais|et (?:le|la|les|l|on|vous|il|elle|aucune?|rien|votre)) /.test(s.slice(0, -3));

/** The words of `LIMIT` in a text that says "none", so that a rule that is itself "non réglementé" can be told. */
function saysNone(texts: string[], topic: (t: string) => boolean): boolean {
  return texts.some((t) => { const f = fold(t); return topic(f) && FREE.some((re) => re.test(f)); });
}
const TOPICS = ['hauteur|haut', 'emprise', 'recul|retrait|alignement|limites? separati|implant', 'pleine terre|espaces? vert|vegetal|plant', 'stationnement|parking|places?', 'toit', 'facade', 'servitude|protection|monument|patrimoin|abf', 'risque|inond|argile'];

export function against(sentence: string, rules: HeldRule[], texts: string[] = []): 'regle' | 'capacite' | null {
  const s = fold(sentence.replace(/[*_`|]/g, ' ').replace(/\[[\d,;\s]*\]/g, ' '));
  if (onlyAsks(s)) return null;
  if (VERDICT.some((re) => re.test(s)) || FORECAST.some((re) => re.test(s))) return 'capacite';

  const said = TOPICS.filter((t) => new RegExp(` (?:${t})`).test(s));
  const held = [...rules.map((r) => `${r.label} : ${r.value}. ${r.quote}`), ...texts];
  if (FREE.some((re) => re.test(s))) {
    const honest = UNKNOWN.test(s) && !HARD.test(s);
    // "Hauteur : non réglementée" can be repeated, for the height alone.
    const backed = said.length > 0 && said.every((t) => saysNone(held, (f) => new RegExp(` (?:${t})`).test(f)));
    if (!honest && !backed) return 'regle';
  }
  const legal = rules.length > 0 || said.length > 0 || / (?:limite|plafond|maximum|regle)/.test(s);
  if (legal && !NOT_OVER.test(s) && OVER.some((re) => re.test(s))) return 'regle';

  // A ceiling told as a floor, or the reverse.
  if (rules.length) {
    const all = fold(rules.map((r) => `${r.label} ${r.value} ${r.quote}`).join(' '));
    const floor = / (?:minim\w*|au moins|au minimum|inferieure?s? a) /.test(all);
    const ceiling = / (?:maxim\w*|au plus|limite\w*|plafonn\w*|exced\w*|depass\w*|superieure?s? a) /.test(all);
    if (/ (?:minim\w*|au moins|au minimum) /.test(s) && !floor) return 'regle';
    if (/ (?:maxim\w*|au plus|au maximum|plafonn\w*) /.test(s) && !ceiling && floor) return 'regle';
  }
  return null;
}
