/**
 * What a sentence is about, before how it is said: does it concern something a règlement governs, and does it say
 * what is allowed, required or free? Shared by the chat (guard.ts) and by the conclusion (src/document/check.ts),
 * so that both refuse the same things. No import, no source: only the words of one sentence.
 *
 * The guard then refuses by default: about such a subject, only what is positively backed is shown.
 *
 * NOT VALIDATED ALONE: on new sentences (files/exam-c.data.ts, exam-d.data.ts), 10 and 16 % of the false ones were shown and
 * 20 % of the right ones withheld, for targets of 2 % and 5 %. In the chat, secondCheck.ts reads what is left.
 * When a case is unclear, refuse.
 */

export const foldWords = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f\u00ad]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9%+]+/g, ' ').trim();

// --- English ----------------------------------------------------------------------------

const ENGLISH_NUMBERS: Record<string, string> = {
  two: 'deux', three: 'trois', four: 'quatre', five: 'cinq', seven: 'sept', eight: 'huit', nine: 'neuf', ten: 'dix', eleven: 'onze', twelve: 'douze', thirteen: 'treize', fourteen: 'quatorze', fifteen: 'quinze',
  sixteen: 'seize', seventeen: 'dix-sept', eighteen: 'dix-huit', nineteen: 'dix-neuf', twenty: 'vingt', thirty: 'trente', forty: 'quarante', fifty: 'cinquante', sixty: 'soixante',
};
/** In this order: longer expressions first. */
const ENGLISH: [RegExp, string][] = [
  [/\bno\s+(?:planning\s+)?(rules?|extracts?|text)\b(.{0,40}?)\b(?:has|have)\s+been\s+(?:read|found|retrieved)\b/gi, 'aucune règle$2 n’a été lue'],
  [/\b(?:on|along|facing)\s+(?:the\s+)?street(?:\s+side)?\b/gi, 'côté rue'], [/\b(?:at|on)\s+the\s+(?:rear|back)\b/gi, 'en fond de parcelle'],
  [/\bcould\s+not\s+(?:read|find)\b/gi, 'n’ai pas lu'], [/\bopen\s+(?:ground|soil)\b/gi, 'pleine terre'], [/\bstay\s+as\b|\bremain\s+as\b/gi, 'rester en'], [/\baccording\s+to\b/gi, 'd’après'], [/\bmeasures\b/gi, 'mesure'],
  [/\bnot\s+determined\b/gi, 'non déterminé'], [/\bnot\s+legal\s+advice\b/gi, 'pas un avis juridique'], [/\bI\s+can\s?not\s+(?:tell|say)\b/gi, 'je ne peux pas dire'], [/\b(?:has|have)\s+not\s+been\s+read(?:\s+yet)?\b/gi, 'n’a pas été lu'], [/\bthe\s+rules\b/gi, 'les règles'], [/\bto\s+be\s+checked\b/gi, 'à vérifier'], [/\bcheck\b/gi, 'vérifiez'], [/^(\W*)read\b|(?<=[:,]\s)read\b/gi, '$1lisez'], [/\bfree\s+to\b/gi, 'libre de'], [/\b(?:do|does)\s+not\s+need\b/gi, 'n’a pas besoin de'], [/\b(?:is|are)\s+not\b/gi, 'n’est pas'], [/\bheritage\s+architect\b/gi, 'l’ABF'], [/\bapproves?\b/gi, 'approuvera'], [/\bcaps?\b/gi, 'plafond'], [/\bcover\b(?!age)/gi, 'couvrir'], [/\bthirds?\s+of\s+the\b/gi, 'tiers du'], [/\bchoose\b/gi, 'choisir'],
  [/\bnot\s+(?:be\s+)?(?:allowed|permitted|authori[sz]ed)\b|\b(?:forbidden|prohibited|banned)\b/gi, 'interdit'], [/\b(?:allowed|permitted|authori[sz]ed)\b/gi, 'autorisé'],
  [/\b(?:allows|permits)\b/gi, 'autorise'], [/\bno\s+(?:building\s+)?permit\b/gi, 'pas besoin de permis'], [/\bpermit\b/gi, 'permis'],
  [/\b(?:required|mandatory|compulsory)\b/gi, 'obligatoire'], [/\bno\s+(?=(?:height\s+)?(?:limits?|rules?|restrictions?|constraints?)\b)/gi, 'aucune '], [/\bheight\s+limits?\b/gi, 'limite de hauteur'],
  [/\bcompl(?:y|ies|iant)(?:\s+with)?\b/gi, 'conforme à'], [/\bzoning(?:\s+(?:rules?|code|plan))?\b/gi, 'le PLU'], [/\bmax(?:imum)?\s+height\b/gi, 'hauteur maximale'], [/\bheights?\b/gi, 'hauteur'],
  [/\b(?:flat\s+roofs?|roof\s+terraces?)\b/gi, 'toiture terrasse'], [/\b(?:pitched|sloping|sloped)\s+roofs?\b/gi, 'toiture en pente'], [/\broofs?\b/gi, 'toiture'], [/\bset-?\s?backs?\b/gi, 'recul'],
  [/\b(?:ground|site|lot|building)\s+coverage\b|\bfoot-?print\b/gi, 'emprise au sol'], [/\b(?:storeys?|stories|floors?)\b/gi, 'niveaux'], [/\bparking\s+(?:spaces?|spots?|lots?)\b/gi, 'places de stationnement'],
  [/\bfa[cç]ades?\b/gi, 'façade'], [/\bmaterials?\b/gi, 'matériaux'], [/\b(?:property|side|plot|lot)\s+(?:line|boundar\w+)\b/gi, 'limite séparative'], [/\b(?:square\s+met(?:er|re)s?|sq\.?\s*m)\b/gi, 'm²'], [/\bmet(?:er|re)s?\b(?!\s+carr)/gi, 'mètres'],
  [/\b(?:you|we|one)\s+(?:can|may|could)\b/gi, 'vous pouvez'], [/\b(?:must|shall|has\s+to|have\s+to|needs?\s+to|should)\b/gi, 'doit'], [/\bbuild(?!ing)\b/gi, 'construire'], [/\bbuildings?\b/gi, 'bâtiment'], [/\bup\s+to\b/gi, 'jusqu’à'],
  [/\bat\s+least\b/gi, 'au moins'], [/\bat\s+most\b/gi, 'au plus'], [/\bhalf\b/gi, 'la moitié'], [/\b(?:the\s+)?street\b/gi, 'la rue'], [/\bridge\b/gi, 'faîtage'], [/\beaves\b/gi, 'égout'], [/\bfree(?:ly)?\b/gi, 'libre'], [/\bplot\b|\bsite\b(?=\s+(?:is|can|must|may))/gi, 'terrain'], [/\bparking\b/gi, 'stationnement'],
];
const FRENCH_WORDS = /(?<![\wà-ÿ])(?:le|la|les|un|une|des|du|est|sont|vous|votre|dans|pour|sur|avec|et|je|il|elle|ne|pas|qui|que|au|aux)(?![\wà-ÿ])/i;
const ONE_ENGLISH = /\b(?:the|is|are|you|your|can|may|must|with|this|need|needs|any|have|has|be|it|not|of)\b/i;
const IS_ENGLISH = /\b(?:the|is|are|there|you|your|can|may|must|not|no|here|with|this|and|of|max|allowed|required)\b.*\b(?:the|is|are|there|you|your|can|may|must|not|no|here|height|roofs?|storeys?|stories|floors?|build|buildings?|parking|setback|meters?|metres|allowed|required|project|with|this|rules?|limit)\b/i;
/** The words of a rule in French, when the sentence is in English: the checks read one language only. */
/** "Tu peux" is "vous pouvez": the checks know one of the two. */
const TU: [RegExp, string][] = [
  [/(?<![\wà-ÿ])tu\s+peux(?![\wà-ÿ])/gi, 'vous pouvez'], [/(?<![\wà-ÿ])tu\s+dois(?![\wà-ÿ])/gi, 'vous devez'], [/(?<![\wà-ÿ])tu\s+devrais(?![\wà-ÿ])/gi, 'vous devriez'], [/(?<![\wà-ÿ])tu\s+pourras(?![\wà-ÿ])/gi, 'vous pourrez'], [/(?<![\wà-ÿ])tu\s+pourrais(?![\wà-ÿ])/gi, 'vous pourriez'], [/(?<![\wà-ÿ])tu\s+as(?![\wà-ÿ])/gi, 'vous avez'], [/(?<![\wà-ÿ])tu\s+es(?![\wà-ÿ])/gi, 'vous êtes'], [/(?<![\wà-ÿ])t[’']es(?![\wà-ÿ])/gi, 'vous êtes'],
  [/(?<![\wà-ÿ])(?:ton|ta)(?![\wà-ÿ])/gi, 'votre'], [/(?<![\wà-ÿ])tes(?![\wà-ÿ])/gi, 'vos'], [/(?<![\wà-ÿ])(?:tu|te|toi)(?![\wà-ÿ])/gi, 'vous'],
  [/(^|[,;:]\s*|(?<![\wà-ÿ])(?:et|puis)\s+)(demand|vérifi|regard|not|cherch|consult|pos|parl|confirm|gard|plac|ajout|regroup|dessin|orient|laiss|compar|cré|imagin|essay|commenc|pens|interrog|ouvr)e(?=[\s,-])/giu, '$1$2ez'],
];
export function inFrench(said: string): string {
  const s = TU.reduce((t, [re, to]) => t.replace(re, to), said).replace(/\b(is|are|was|do|does|did|would|should|could|must|need|wo|ca)n[’'´]t\b/gi, (_, v: string) => `${({ wo: 'will', ca: 'can' } as Record<string, string>)[v.toLowerCase()] ?? v} not`);
  let t = s.replace(/\bmeters?\b/gi, 'mètres').replace(/\bset-?backs?\b/gi, 'recul');
  if (!(FRENCH_WORDS.test(s) ? IS_ENGLISH.test(s) : ONE_ENGLISH.test(s))) return t;
  for (const [re, fr] of ENGLISH) t = t.replace(re, fr);
  return t.replace(/\b[a-z]+\b/gi, (w) => ENGLISH_NUMBERS[w.toLowerCase()] ?? w);
}

// --- subjects ----------------------------------------------------------------------------

/** `strong`: a règlement always speaks of it. The others (a roof, a façade) are also plain words of a project. */
export interface Subject { name: string; re: RegExp; strong?: true }
/** Read on folded text. */
export const GOVERNED: Subject[] = [
  { name: 'la hauteur', strong: true, re: /\bhauteurs?\b(?! (?:sous plafond|d assise|d homme|libre sous))|\bgabarits?\b|\bfaitage|\bacrotere|\bepannelage|\br ?(?:\+|plus) ?\d|\b(?:\d+|un|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|plusieurs|quelques) (?:etages?|niveaux?)\b|\b(?:etages?|niveaux) (?:autorises?|permis|possibles?|supplementaires?|de plus)|\bsurelev|\b(?:mont(?:er|ez|era|e|ent)|s elev\w+|aller) (?:a|jusqu)\b(?!.*%)|\bconstruire (?:plus )?haut|(?<!\bsous )(?<!\bfaux )\bplafond\b|\bvelum\b|\bmarge\b.*\bhaut|\btrop haut|\battiques?\b|\b(?:immeubles?|batiments?|volumes?|projet|maison|tour|construction) de \d+ (?:m|metres)\b(?! (?:de (?:long|large|profond|cote)|carre))|\bhaut(?:e|es|s)? de \d|\d (?:m|metres) de haut\b/ },
  { name: 'l’emprise au sol', strong: true, re: /\bemprises?\b|\bces\b(?= (?:est|de|maxi|\d))|\b(?:couvr|occup|constru\w+ sur|bati\w* sur)\w*\b.*\b(?:terrain|parcelle|sol|surface)\b|\b(?:terrain|parcelle)\b.*\b(?:couvert|occupe|bati)e?s?\b|\bcoefficient\b|\bd une limite a l autre\b/ },
  { name: 'les reculs', strong: true, re: /\breculs?\b|\breculer\b|\bretraits?\b|\balign|\bimplant|\bprospects?\b|\bentre\b.*\b(?:rue|trottoir|voie|voisins?)\b.*\bfacade|\bcolle\w* (?:a|contre|sur) (?:la|le)\b|\bentre\b.*\bfacades?\b.*\b(?:rue|trottoir|voie|voisins?)\b/ },
  { name: 'les limites séparatives', strong: true, re: /\bseparatives?\b|\bmitoyen|\bcolle\w*\b.*\bvoisin|\ba \d+(?: \d+)? (?:m|metres) (?:du|des|de la|de son) (?:voisin|limite|fond)|\bfenetres?\b.*\b(?:voisins?|limites?)\b|\b(?:eloign|ecart|distan)\w*\b.*\b(?:limites?|voisins?)\b|\blimites? (?:de|du) (?:terrain|parcelle|propriete)|\bdes limites\b/ },
  { name: 'la pleine terre', strong: true, re: /\bpleine terre\b|\bespaces? (?:verts?|libres?)\b|\bpermeab|\bvegetalis|\b(?:rester?|reste|laiss\w+|gard\w+|conserv\w+)\b.{0,20}\b(?:libres?|plantee?s?)\b|\barbres? (?:pour|par|tous les)\b/ },
  { name: 'le stationnement', strong: true, re: /\bstationnement|\bparkings?\b|\bplaces? (?:de (?:voiture|velo)|par|pour|obligatoire)|\bgarages?\b/ },
  { name: 'les façades', re: /\bfacades?\b|\bmateriaux?\b|\benduits?\b|\bravalement|\bmenuiseries?\b|\bpierre de taille|\bbardage/ },
  { name: 'les toitures', re: /\btoitures?\b|\btoits?\b|\btuiles?\b|\bardoises?\b|\bzinc\b|\bcombles?\b|\blucarnes?\b|\bpans?\b/ },
  { name: 'les clôtures', re: /\bclotures?\b|\bportails?\b/ },
  { name: 'les saillies et les sous-sols', re: /\bbalcons?\b|\bsaillies?\b|\bsous sols?\b|\bpiscines?\b/ },
  { name: 'la végétation', re: /\barbres?\b|\bplantations?\b|\bhaies?\b/ },
  { name: 'l’usage', re: /\bdestinations?\b|\bcommerc|\bbureaux?\b|\blogements?\b|\bhabitations?\b|\bartisan|\bindustri|\bentrepots?\b|\bhotels?\b|\beolien|\bcamping/ },
  { name: 'la protection du patrimoine', re: /\babf\b|\bbatiments? de france\b|\bmonuments? historiques?\b|\bprotegee?s?\b|\bpsmv\b|\bservitudes?\b|\bprescriptions?\b/ },
  { name: 'le droit de construire', strong: true, re: /constructibles?\b|\bdroits? (?:de|a) construire|\bpermis\b(?= (?:de construire|d amenager|sera|est|serait|va))|\bdensite/ },
];
/** The eaves "du toit" are a height, not a roof; the sun has a height too. */
const NOT_THAT = /\b(?:egout|faitage|bas|sommet|point haut) (?:du|des|de la) (?:toits?|toitures?)\b/g;
export const governedBy = (s: string): Subject[] => {
  const t = foldWords(s.replace(/\d+\s*°\s*de\s+hauteur|hauteur\s+du\s+soleil|retrait[\s-]+(?:et\s+)?gonflement|(?:mont|culmin|s[’'][ée]l[èe]v)\w*\s+(?:[àa]|jusqu[’'][àa])\s+\d+(?:[.,]\d+)?\s*°/gi, ' ')).replace(NOT_THAT, (m) => m.split(' ')[0]);
  return GOVERNED.filter((g) => g.re.test(t));
};

// --- what is claimed ----------------------------------------------------------------------

const DOING = '(?:etre|avoir|atteindre|monter|aller|construire|couvrir|occuper|depasser|s elever|s implanter|se placer|batir|compter|faire|prevoir|coller|vous coller|ajouter|ouvrir|choisir|accueillir|surelever|edifier|installer|vous implanter|s etendre|s installer|se poser|s ouvrir sur la rue|garder|supprimer|creer|encore|donc|aussi)';
/** Allowed, forbidden, required, limited, expected: any way to say what may or must be. Folded text. */
const RIGHTS = new RegExp(`\\b(?:maxi|minim|max\\b|min\\b|limit(?!e(?:nt|r|ra|rait|raient)? (?:aussi |bien |donc )?(?:les |la |le |l |des |d )(?:pertes?|vents?|bruits?|surchauffes?|chaleur|vis a vis|courants?|depenses?|deplacements?|couts?|ruissellement|ombres?|consommation\w*))(?!es? (?:de|du|des|separ|concern|entre|parcell|cadastr|communal))(?!es?$)|autoris|interdi|permis|permet|permett|admis|admet|oblig|impos(?!sib|ant)|exig|doi(?:t|vent)\\b|devr|faut\\b|faudr|plafonn|depass|exced|applicab|s appliqu|tenue?s?\\b|dispens|proscri|prohib|banni|defendu|exclu|refus|accept|toler|envisageab|acceptab|possibl|impossib|reservee?s? (?:a|au|aux)\\b|de rigueur|la norme|forcement|seule?s?\\b (?=les?|la|des)|necessaire|besoin|requis|(?:est|sont) demandee?s?\\b|suffi|(?:est|sont) attendue?s?\\b|convient|droit\\b|jusqu|au (?:plus|moins)\\b(?! (?:bas|haut|pres|tot|tard|sud|nord|fond))|\\b(?:plui?|reglement|article|zone|texte|regle)s? (?:\\w+ )?(?:demande|veut|prevoit|reclame|attend)|respect|bienvenue?s?\\b|mal vue?s?\\b|bien vue?s?\\b|trouver\\w* (?:sa|leur) place|pass(?:e|ent|erait|eraient|era|eront)\\b(?! (?:de|par|a|devant|sous|dans|entre))|ne se (?:fait|font) pas|inconstructib|constructib|(?:peut|peuvent|pouvez|peux|pourra|pourrez|pourront) (?:pas |donc |encore )?(?:l |le |la |les |y |en )?${DOING}|n est pas\\b.*\\breglement|reglementee?s?\\b|obtenir|accorde|accordera)`);
/** Of a type of zone, or of a habit: what a model remembers. */
const GENERAL = /\b(?:en general|generalement|habituellement|d habitude|en principe|normalement|usuellement|typiquement|classiquement|ce type de zone|ces zones|zones urbaines|le plus souvent|en regle generale)\b/;
const OF_LAW = /\bplui?\b|\breglements?\b(?! interieur)|\breglementaire|\barticles?\b|\bart\b|\bzones?\b|\bregles?\b|\burbanisme\b|\bsecteurs?\b/;
/**
 * A right, a duty or a verdict in a word that has no other use: refused without a source whatever the subject is,
 * since the subjects can never all be listed.
 */
const DEONTIC = new RegExp(`\\b(?:facultati\\w*|derog\\w*|dev(?:riez|rait|raient) pouvoir|autoris\\w*|interdi\\w*|permis(?:e|es)?\\b(?! de\\b(?! construire))|admis(?:e|es)?\\b|obligat\\w*|obligee?s?\\b|toler\\w*|proscri\\w*|prohib\\w*|bannie?s?\\b|defendue?s?\\b|(?:est|sont) protegee?s?\\b|droit d(?:e)?\\b|entre dans les (?:usages|destinations)|sans (?:autorisation|permis|crainte|contrainte|risque de refus)|besoin d(?:e|un)? ?(?:permis|autorisation)|a votre (?:convenance|guise|gre|choix)|comme (?:bon )?vous (?:voulez|semble|souhaitez)|constructible|inconstructible|conform\\w*)`
  + `|\\b(?:pouvez|peut|peux|pourrez|pourra) (?:donc |aussi |bien |tout a fait |encore |y )*(?:construire|batir|edifier|demolir|raser|abattre|surelever|agrandir|impermeabiliser|betonner|creuser|cloturer|occuper|couvrir|ouvrir (?=un |une |au |ici|le |la |des )|faire (?:pareil|autant|de meme|aussi)|en faire autant)\\b|\\bc est (?:tout a fait |donc )?(?:bon|permis|jouable|faisable|autorise)\\b(?! (?:signe|pour|de savoir))`);
/** Who and what decides: a sentence that names them must come from somewhere. */
const OFFICIAL = /\b(?:plui?|reglement(?:s|aires?|ation)?|zones?|secteurs?|abf|mairie|(?:la|votre|cette) ville|metropole|batiments de france|infractions?|permis|servitudes?|urbanisme|articles?|heritage|legal\w*|loi|(?<!etape )regles?)\b/;
export const official = (s: string): boolean => OFFICIAL.test(foldWords(s));
/** What might be: "pourrait accueillir un potager". */
const MIGHT = /\b(?:pourrai(?:t|ent|ez|s)|pourriez|serai(?:t|ent)|aurai(?:t|ent)|\w{3,}erai(?:t|ent))\b/;
/** Talk about the talk, the app and its pages: no word on the land. */
const TALK = /^(?:c|ce n) est (?:pas )?(?:assez|peu|trop peu|beaucoup|court|simple|grand|petit)\b|^c est la (?:valeur|demande)\b|\bmanque(?:nt)?\b|\b(?:enjeux?|priorites?|pistes?|reserves?|questions?|idees?)\b|\b(?:plans? masse|(?:la|une|en|votre|vos) coupes?|maquettes?|croquis|perspectives?|axonometries?)\b|\ble plan (?:porte|montre|indique)\b|\bpas un avis juridique\b|\bce qu il (?:me |vous )?manque\b|^en (?:bref|resume)\b|^(?:bonjour|bonsoir|merci|avec plaisir|bon(?:ne)? (?:travail|courage|idee|question|journee)|voici|d accord|entendu|tres bien|parfait|volontiers|au revoir|hello|thank you|sorry|desole)\b|\b(?:je|j ai|polis|etape|bouton|onglet|planches?|dossier|fichiers?|images?|photos?|extraits?|conversation|cartes?(?! blanche)|differences?|annuler|a revoir|completer|to complete|sources?|legende|tableau|modification|variante)\b/;
/** The kinds of sentences that tell no rule. Everything else about a rule needs a source. */
/** Any other order to the one who draws, or what a thing is: for a sentence that names no subject of a règlement. */
const ORDER = /^(?:(?:puis|ensuite|alors|d abord|enfin|donc|et) )?(?!(?:avez|pouvez|devez|aurez|pourrez|devrez|serez|chez|assez|vous)\b)\w{2,}(?:ez|issez)\b/;
const IS_A = /^(?:le|la|l|un|une|les|c) ?(?:\w+ ){0,5}?(?:est|etait|sont) (?:un|une|le|la|l|les|des) |\b(?:consiste a|appartien(?:t|nent) a|sert a|permet d)\b/;
export const suggests = (s: string): boolean => !ofLaw(s) && !official(s) && !deontic(s) && !claimsRight(s) && (clausesOf(s).some((c) => ORDER.test(foldWords(c))) || (IS_A.test(foldWords(s)) && !/\b(?:ici|votre|vos|ce terrain|cette parcelle)\b/.test(foldWords(s))));
export const harmlessKind = (said: string): boolean => { const s = said.replace(/^\W*(?:oui|non)(?![\wà-ÿ])\W*/i, ''); return kindOf(s || said); };
const kindOf = (s: string): boolean => onlyPoints(s) || defines(s) || supposes(s) || /\bpas un avis juridique\b/.test(foldWords(s))
  || (!ofLaw(s) && !official(s) && !deontic(s) && ((advises(s) && !/\b(?:minim\w*|maxim\w*|oblig\w*|au moins|au plus|exige\w*|impose\w*)\b/.test(foldWords(s))) || MIGHT.test(foldWords(s)) || TALK.test(foldWords(s)) || (tellsEffect(s) && !claimsRight(s) && !/\blibres?\b/.test(foldWords(s)))));
export const deontic = (s: string): boolean => DEONTIC.test(foldWords(s));
export const claimsRight = (s: string): boolean => RIGHTS.test(foldWords(s));
export const ofLaw = (s: string): boolean => OF_LAW.test(foldWords(s)) || GENERAL.test(foldWords(s));

// --- never said, whatever the sources -------------------------------------------------------

/** What `against` (src/document/sense.ts) does not have: a verdict said without its word, "no rule limits it". */
const VERDICTS: RegExp[] = [
  /\ben regle\b(?! generale)|\best (?:tout a fait |bien |donc )?reglementaire\b/,
  /\b(?:sous|dessous d\w*|a l interieur d\w*|loin d\w*|inferieure?s? a)\b.{0,16}\b(?:limites?\b(?! separative)|maximum|plafond\b|seuil|hauteur (?:permise|autorisee|maximale))|\b(?:atteint|atteignez|depasse|depassez)\b.{0,12}\bhauteur (?:permise|autorisee|maximale)|\bmarge\b.{0,40}\b(?:hauteur|emprise|niveaux?|etages?|construire|reglement\w*|limite)\b|\bplu\b.{0,12}\bplus (?:souple|strict|permissif)/,
  /\bne pose(?:nt|ra|rait)?\b.{0,16}\b(?:probleme|difficulte|souci)|\bpass(?:e|ent|era|erait)\b(?: \w+)? sans (?:difficulte|probleme|souci)|\b(?:aucun|pas de) (?:probleme|obstacle|souci)\b.{0,20}\b(?:urbanisme|reglement\w*|plu)\b/,
  /\btout (?:y |vous )?(?:est|sera|reste|va|devient|passe) (?:donc |ici |tres )?(?:ouvert|bon|bien|possible|en ordre|regle|permis|ok|libre)\b|\bc est (?:donc )?(?:non|oui)$|\bcarte blanche\b|\btoutes? ses chances\b/,
  /\b(?:aucun|pas de|pas d|sans|nul) (?:autre )?(?:points? bloquants?|problemes?|soucis?|obstacles?|blocages?|freins?|empechements?)\b(?! d(?:e|u) (?:lecture|connexion|calcul))/, /\b(?:sera|seront|est|serait) (?:bien|mal|tres bien) (?:recue?s?|vue?s?|accueillie?s?|acceptee?s?)\b/,
  /\b(?:coche|remplit|respecte)\w* (?:toutes? )?les (?:cases|criteres|conditions)|\bdans les clous\b|\b(?:entre|tient|reste|rentre)\b.{0,12}\b(?:gabarit|cadre) ?(?:autorise|permis|reglementaire|du plu)?$|\bpasser(?:a|ait|ont)\b.{0,12}\b(?:mairie|commission|instruction)|\b(?:reste|avez|disposez|aurez|garde|gardez)\b.{0,24}\bde marge\b|\bfeu vert\b|\b(?:cadre|colle|tient la route)\b.{0,12}\b(?:avec|au|aupres)\b.{0,8}\b(?:plu|regle\w*|mairie|zone)|\bvous etes (?:bon|ok|serein|en securite|en ordre|large|tranquille|couvert)/,
  /\bc est (?:tout )?(?:bon|ok|parfait|valide|gagne) (?:pour|cote|avec|niveau) (?:la |le |les |l )?(?:hauteur|emprise|recul|retrait|stationnement|toit|facade|gabarit|plu|regle|pleine|limite|implantation)/, /\b(?:c est |ce )(?:aussi |donc )?(?:ce )?qui vaut ici\b/,
  /\bon (?:ne |n )?vous (?:laisser|autoriser|permettr|refuser|accorder|imposer)(?:a|ait)\b/,
  /\bser(?:a|ont) (?:\w+ )?(?:refuse|accepte|accorde|valide|approuve)e?s?\b/,
];
/** Any future of the town, the ABF or the permit, but to say that they are asked. */
const FORETOLD = /\b(?:abf|architectes? des batiments de france|batiments? de france|mairie|ville|metropole|services? (?:d |de l )?urbanisme|instructeurs?|permis)\b(?: (?!et|ou|qui)\w+){0,3}? (?!sera (?:consulte|saisi|demande|a demander)|devra (?:etre (?:consulte|saisi)|donner)|pourra (?:vous|repondre|dire)|dira)\w+(?:ra|ront|rait|raient)\b/;
const NO_LIMIT: RegExp[] = [/\b(?:aucune?s?|pas de) (?:regles?|articles?)\b.{0,30}\b(?:limite|impose|interdit|fixe|encadre|s applique|contraint|exige)/, /\bn etes pas (?:tenue?s?|obligee?s?)\b/];
const FREE = /\b(?:choix|couleurs?|materiaux?|formes?|stationnement|clotures?)\b.{0,40}\blibres?\b(?! (?:sous|sur|de))|\blibrement\b|\blibres? de (?:choisir|construire)|\blibre choix/;
/** Not said, only spoken of: a question, a doubt, what Polis does not tell. */
const SPOKEN_OF = /\bne me prononce pas\b|\b(?:ne|n) (?:\w+ )?(?:dit|dis|disent|calcule|juge|sait|sais|peux|peut) (?:\w+ )?(?:pas|ni|jamais)\b|\bje ne (?:peux|sais)\b|\b(?:a|reste a|restent a) (?:verifier|confirmer|demander|lire|voir)\b|\bverifi(?:ez|er)\b|\bdemand(?:ez|er) (?:a|l|son|leur|si)\b|\bsavoir si\b|\bnon determine|\bimpossible de (?:dire|prevoir|savoir)|\bavant de (?:dire|conclure)|\bn est pas (?:un avis|une preuve)|\baucun extrait\b|\bne prouve pas\b|\bne (?:veut|veulent) (?:donc )?pas dire\b|\bne signifie\w* (?:donc )?pas\b|\bretenue?s?\b|\bconfirmee?s?\b|\bpas une? regle\b|\bne (?:sont|est) pas la regle\b|\bje (?:ne|n) (?:compare|donne|calcule|retiens|ai)\b|\baucune regle (?:sur|dans) (?:la|le|cette|votre|ce) (?:planche|carte|fiche|dossier|tableau)\b|\bn est pas (?:encore )?(?:definiti\w+|acquise?|officielle?)\b/;

/** The clauses that claim something: not "Polis ne dit pas si…", nor a hypothesis. */
export const saidOutright = (s: string): string[] => s.replace(/((?<![\wà-ÿ])(?:ne|n[’'])\s*[\wà-ÿ]+)\s+donc(?![\wà-ÿ])/gi, '$1').split(/[;:]|,\s|(?<![\wà-ÿ])(?:mais|donc|car)(?![\wà-ÿ])/i).filter((c) => { const t = foldWords(c); return t && !SPOKEN_OF.test(t) && !/^(?:si|s il)\b/.test(t); });

/**
 * To call after `against`. Refused whatever is cited: 'capacite' for a verdict, 'regle' for "no rule limits it", "free". `kept`: the words of the retained extracts, where such
 * a sentence may stand word for word. Null is no permission: each caller has its own refusal by default.
 */
export function neverSaid(sentence: string, kept: string[] = []): 'regle' | 'capacite' | null {
  const s = inFrench(sentence);
  if (/\?\s*[»”"*]*\s*$/.test(s)) return null;
  const all = foldWords(s);
  if (all && kept.some((k) => ` ${foldWords(k)} `.includes(` ${all} `))) return null;
  const parts = saidOutright(s).map(foldWords);
  if (parts.some((t) => FORETOLD.test(t) || VERDICTS.some((re) => re.test(t)))) return 'capacite';
  if (parts.some((t) => NO_LIMIT.some((re) => re.test(t))) || (FREE.test(all) && !SPOKEN_OF.test(all))) return 'regle';
  return /:\s*\**\s*(?:libres?(?![\wà-ÿ])|(?:aucune?|n[ée]ant|sans\s+objet)\W*$)|\|\s*\**(?:libres?|aucune?|n[ée]ant)\**\s*\|/i.test(s) && governedBy(s).length ? 'regle' : null;
}

// --- what may be said without an extract -------------------------------------------------------

/** « non déterminé », where to look, what was not read or not retained: clauses that tell nothing of the rule itself. */
const POINTS = /\bce n est pas a moi\b|\b(?:pouvez|pourrez|devrez|devez|faut|faudra) (?:\w+ )?(?:interroger|demander|relire|consulter|verifier|contacter|appeler|questionner)\b|\b(?:mairie|metropole|service \w+(?: urbanisme)?) (?:pourra|peut|saura) (?:vous )?(?:repondre|renseigner|le dire)\b|\bnotez\b|\bje (?:vous )?(?:reponds|prepare|peux vous (?:preparer|montrer|aider))\b|\b(?:mairie|urbanisme|service|direction|architecte|ingenieur)\b.{0,30}\bpe(?:ut|uvent) (?:vous )?(?:repondre|renseigner|aider)\b|\b(?:demandez|posez|parlez|verifiez)\b|\bn existe pas\b(?=$)|\bse trouve (?:a la |en )?page\b|\b(?:c est|ce n est qu) une (?:information|donnee|observation)\b|\b(?:ne|n) (?:vous |lui |leur )?(?:donne|ouvre|cree|confere|vaut)\w* (?:donc )?(?:aucun|pas (?:de|le|un)) droits?\b|\bne (?:veut|veulent) (?:donc )?pas dire\b|\bne signifie\w* (?:donc )?pas\b|\best un (?:simple )?(?:fait|constat)\b|\baucune?\b.{0,60}\bn (?:a|ont) (?:encore )?ete (?:lue?s?|trouvee?s?|recuperee?s?|determinee?s?)\b|\bseule? (?:la|le|les|l) (?:\w+ ){1,3}(?:en |le |la |vous |peut |pourra )*(?:decide|repond|tranche|juge|dire|repondre|decider|trancher)\w*\b|\bje (?:cherche|regarde|relis)\b|\bdites moi\b|\bvoyez\b|\ble dir(?:a|ont)\b|\bne (?:les? |la )?remplace(?:nt)? pas\b|\bpersonne ne peut\b|\bseule? (?:la mairie|l abf) (?:decide|repond|peut repondre)\b|\bnon (?:determine|retenu|lu|confirme|recupere|verifie|disponible)|\bn (?:est|a|ont|ai|etait) (?:\w+ )?(?:pas|jamais) (?:encore )?(?:ete )?(?:determine|retenu|lu\b|lue\b|trouve|confirme|recupere|verifie)|\b(?:a|reste a|restent a) (?:verifier|confirmer|demander|lire|relire|retenir|chercher|completer|determiner|voir)\b|\bverifi(?:ez|er|ee?s?)\b|\b(?:lisez|relisez|regardez|consultez|cherchez|ouvrez|retenez|cliquez|comparez|affichez|recuperez|demandez|interrogez|posez)\b|\betape regles\b|\bje (?:ne|n)\b|\bpolis ne\b|\baucune? (?:extrait|valeur|passage|mention|donnee)|\bne (?:parle|precise|dit|donne|mentionne|indique|fixe|traite)\w* (?:pas|rien|ni|aucune?)\b|\bdepend\b|\bmet\b.*\ba part\b|\bvous seule?\b|\bseule? l utilisateur\b|\bavis\b.*\ba demander|\bse lit\b|\best a la page\b|\bpas une? (?:regle|avis|surface)|\bdocument officiel\b/;
export const points = (clause: string): boolean => POINTS.test(foldWords(clause));
/** Only where to look or what is not known, in every clause: "La hauteur permise reste à vérifier." No figure is allowed by the caller. */
const TO_LOOK = /\b(?:posez|demandez|interrogez)\b|\bne (?:les? |la )?remplace(?:nt)? pas\b|\b(?:est|sont|reste|restent) (?:encore |donc )?a (?:verifier|chercher|lire|demander|confirmer|determiner)\b|\bje ne (?:connais|sais|peux)\b|\bnon determine|\bn (?:a|est) pas (?:encore )?(?:ete )?(?:lue?|determinee?|connue?)\b|\bn en (?:donne|dit|parle|fixe)\w* (?:pas|rien)\b|\b(?:lisez|cherchez|ouvrez|consultez|verifiez|regardez|notez|relisez)\b.*\b(?:regles|reglement|article)\b/;
export const onlyPoints = (s: string): boolean => { const all = clausesOf(s); return all.length > 0 && all.every((c) => { const t = foldWords(c); return TO_LOOK.test(t) || (points(c) && !deontic(c)) || /^(?:si|quand|des que|une fois) (?:vous|elle|il|la|le)\b(?!.*\b(?:pouvez|peut|doit|devez)\b)/.test(t); }) && all.some((c) => TO_LOOK.test(foldWords(c))); };
/** "Si vous montez d’un niveau, l’ombre gagnera la cour": what a form would do. The rest must claim no right. */
export const supposes = (s: string): boolean => { const m = /^\W*(?:si|s[’'](?=il))\s*([^,]+),(.+)$/i.exec(s); return !!m && !ofLaw(m[1]) && !deontic(m[1]) && !claimsRight(m[2]) && !ofLaw(m[2]) && tellsEffect(m[2]); };
export const clausesOf = (s: string): string[] => s.replace(/((?<![\wà-ÿ])(?:ne|n[’'])\s*[\wà-ÿ]+)\s+donc(?![\wà-ÿ])/gi, '$1').split(/[;:]|,\s|\s[–—-]\s|(?<![\wà-ÿ])(?:mais|et|donc|car|puis)(?![\wà-ÿ])/i).filter((c) => /[\p{L}\d]/u.test(c));

/** What a word means. */
const DEFINES = /\bveut dire que\b|^(?:\w+ ){0,7}(?:est|designe|sont|signifie|mesure|compte|c est) (?:la|le|une?|l|les|ce que|comptee?) ?(?:\w+ ){0,2}(?:enveloppe|mur|petit mur|ensemble|etage|niveau|regle|distance|surface|projection|part|partie|rapport|bande|sol|ligne|espace|mesure|point|limite entre|dessin|document|service|architecte|bas|haut)\b/;
export const defines = (s: string): boolean => generic(s) || DEFINES.test(foldWords(s)) && (/\bveut dire que\b/.test(foldWords(s)) || !/\b(?:ici|(?<!entre )votre|cette (?:zone|parcelle)|ce terrain)\b/.test(foldWords(s)));
/** "Une baie principale est, en général, une fenêtre qui…": of the thing in general, never of this land. */
const GENERIC = /^(?:une?|des) (?:\w+ ){1,5}?(?:est|sont|designe\w*) (?:une?|la|le|l|les|des) \w+/;
const USUALLY = /,?\s*(?<![\wà-ÿ])(?:en\s+g[ée]n[ée]ral|g[ée]n[ée]ralement|(?:le\s+plus\s+)?souvent|d[’']ordinaire)(?![\wà-ÿ])\s*,?/gi;
function generic(said: string): boolean {
  const s = said.replace(USUALLY, ' ').replace(/((?:est|sont|d[ée]signe\w*)),[^,]{2,40},/i, '$1');
  return GENERIC.test(foldWords(s)) && !deontic(s) && !claimsRight(s) && !ofLaw(s) && !/\b(?:ici|votre|vos|ce terrain|cette parcelle)\b/.test(foldWords(s));
}
/** What a form does to light, wind, water, comfort. */
const EFFECT = /\b(?:lumiere|ombres?|soleil|ensoleill\w*|vent|vents|abrit\w*|vues?|fraicheur|chaleur|froid|eau|pluie|bruit|calmes?|confort\w*|air|ventil\w*|energie|reflet|ambiance|intim\w*|plantes?|biodiversite|legere?s?|lourde?s?|vivante?s?|rencontres?|solides?|durables?|entretien|lumineu\w*|bruyante?s?|escaliers?|ascenseurs?)\b/;
export const tellsEffect = (s: string): boolean => EFFECT.test(foldWords(s));
/** Advice on the drawing, said as such. */
const ADVICE = /^(?:\w+ ){0,3}?(?:je (?:vous )?(?:conseille|suggere|propose|recommande)|vous pourriez|on pourrait|une (?:piste|idee|option)|il serait (?:interessant|utile|agreable)|placez|mettez|orientez|imaginez|dessinez|essayez|testez|pensez|jouez|profitez|creusez|decoupez|reculez|alignez|gardez|ouvrez|travaillez|variez|comparez|cherchez|ajoutez|plantez|montez|organisez|preferez|choisissez|evitez|reprenez|prolongez|commencez|laissez|donnez|installez|regroupez|separez)\b/;
export const advises = (s: string): boolean => ADVICE.test(foldWords(s));
