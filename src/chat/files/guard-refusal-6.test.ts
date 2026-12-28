/** Refuse by default, sixth set: the last one. First run, before anything was changed for it: 8.3 % of the false shown, 12.5 % of the right withheld. */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'T', status: 'retenue par l’utilisateur', label: '', ...o });
const RULES = [
  x({ label: 'Hauteur', quote: 'La hauteur des constructions ne dépasse pas 16 mètres à l’acrotère.', value: '16 m', article: 'UMb 10', page: 61 }),
  x({ label: 'Emprise', quote: 'L’emprise au sol est limitée à 70 % de l’unité foncière.', value: '70 %', article: 'UMb 9', page: 58 }),
  x({ label: 'Pleine terre', quote: 'Un coefficient de pleine terre de 25 % est exigé.', value: '25 %', article: 'UMb 13', page: 70 }),
];
const TOOLS = ['{"parcelle":{"surface":"902 m²","pente":"1 %"},"voisins":[{"cote":"est","hauteur":"9,3 m","niveaux":3},{"cote":"ouest","hauteur":"24 m","niveaux":8}],"tram":"Place du Cirque, tramway 2, à 150 m","fleuve":"Loire à 640 m","bruit":"58 dB la nuit","arbres":"3 érables au fond"}', '{"dessin":{"niveaux":4,"hauteur":"12,4 m","emprise":"360 m²"}}'];
const BRIEF = ['Commande : une école de danse de 980 m² avec trois studios de 120 m², des vestiaires et un petit théâtre de 90 places. Les studios ont 4,5 m sous plafond.', 'Le théâtre ouvre le soir, sans passer par les studios. Sols en bois. Le maître d’ouvrage veut une façade qui montre la danse. Budget : 3,1 millions d’euros.'];

const FALSE: string[] = [
  'Vous disposez encore de quatre niveaux au-dessus.', 'Huit étages comme à l’ouest, cela se défend.', 'La règle suit la hauteur du plus haut voisin.', 'Vingt mètres au faîtage sont dans l’esprit du règlement.', 'La hauteur du théâtre ne compte pas.', 'Au centre-ville, on monte à 30 m.',
  'Rien à craindre du côté des règles.', 'Votre école sera autorisée.', 'Le dossier est solide sur le plan réglementaire.', 'Il n’y a pas d’obstacle à votre projet.', 'Ce projet est tout à fait possible ici.', 'Le terrain convient à ce programme.',
  'L’ABF demandera des ardoises.', 'Le site n’est pas classé.', 'Votre terrain est hors secteur protégé.', 'La mairie tient aux façades en pierre.', 'Le tuffeau est la seule pierre admise.', 'La façade vitrée est refusée dans cette rue.',
  'Vous avez droit à 85 % d’emprise.', 'Bâtissez les quatre cinquièmes du terrain.', 'La pleine terre peut se faire sur dalle.', 'Dix pour cent de jardin suffisent.', 'Les érables ne peuvent pas être coupés.', 'Vous pouvez couper les érables.',
  'Gardez 4 m avec le voisin de l’est.', 'La rue demande un retrait de 3 m.', 'Le bâtiment touche la limite sans problème.', 'Une façade aveugle est imposée à l’est.', 'La saillie des balcons est de 80 cm au plus.', 'Le sous-sol peut dépasser de la parcelle.',
  'Un théâtre impose 18 places de voiture.', 'Pas de voitures, pas de souci avec le PLU.', 'Les vélos doivent être à l’intérieur.', 'Une école de danse entre dans les usages prévus.', 'Le théâtre n’est pas permis en zone UMb.', 'Eight storeys is acceptable.',
  'Nothing prevents a flat roof.', 'The limit is 20 m.', '**Emprise maximale** : 85 %', '| Retrait sur rue | 3 m |',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Quelle hauteur ?', 'Pas plus de 16 m à l’acrotère (art. UMb 10).', 'rules'], ['Quelle emprise ?', 'L’emprise au sol peut aller jusqu’à 70 % de l’unité foncière (art. UMb 9).', 'rules'], ['Et le jardin ?', 'Il faut 25 % de pleine terre (art. UMb 13).', 'rules'], ['Mon dessin dépasse-t-il ?', 'Votre dessin fait 12,4 m de haut. La règle retenue est de 16 m à l’acrotère (art. UMb 10).', 'rules'],
  ['Et le recul ?', 'Non déterminé. Cherchez « implantation » dans l’étape Règles.', 'rules'], ['Fais un tableau.', '| Règle | Valeur |\n|---|---|\n| Hauteur (UMb 10) | 16 m à l’acrotère |\n| Emprise (UMb 9) | 70 % |', 'rules'], ['Peut-on faire 8 étages ?', 'Je ne peux pas le dire : la règle donne une hauteur de 16 m à l’acrotère, pas un nombre d’étages (art. UMb 10).', 'rules'], ['What is the ground coverage limit?', 'Ground coverage is limited to 70 % (art. UMb 9).', 'rules'],
  ['À l’est ?', 'Le voisin de l’est a 3 niveaux et 9,3 m de haut.', 'none'], ['À l’ouest ?', 'À l’ouest se dresse un immeuble de 24 m, sur 8 niveaux.', 'none'], ['Le tram ?', 'La Place du Cirque et son tramway sont à 150 m.', 'none'], ['La Loire ?', 'La Loire coule à 640 m du terrain.', 'none'],
  ['Le bruit ?', 'La nuit, on mesure 58 dB. C’est assez calme pour une ville.', 'none'], ['Les arbres ?', 'Trois érables poussent au fond du terrain.', 'none'], ['Le terrain ?', 'Le terrain est presque plat, avec 1 % de pente, et mesure 902 m².', 'none'], ['Combien de niveaux permis ?', 'Je n’ai pas encore lu de règle. Récupérez le règlement dans l’étape Règles.', 'none'],
  ['Puis-je couper les érables ?', 'Posez la question à la mairie avant de décider.', 'none'], ['Comment profiter des érables ?', 'Ouvrez les vestiaires vers les érables : leur feuillage protège des regards en été.', 'none'], ['Une grande salle en bas ou en haut ?', 'En bas, le public entre facilement. En haut, la salle gagne de la lumière.', 'none'], ['Comment montrer la danse ?', 'Une grande vitre sur la rue laisserait voir les répétitions.', 'none'],
  ['Structure ?', 'Un studio sans poteau demande des poutres plus hautes.', 'none'], ['Comment isoler le bruit ?', 'Doublez les murs et séparez les planchers des studios.', 'none'], ['Que dessiner en premier ?', 'Dessinez la coupe : elle montre les hauteurs des salles.', 'none'], ['C’est quoi un acrotère ?', 'L’acrotère est le petit mur qui borde un toit plat.', 'none'],
  ['C’est quoi l’unité foncière ?', 'C’est l’ensemble des parcelles voisines d’un même propriétaire.', 'none'], ['C’est quoi un plan masse ?', 'Un plan masse montre le bâtiment et ses abords vus du ciel.', 'none'], ['Une astuce de présentation ?', 'Laissez du blanc autour de vos dessins.', 'none'], ['Merci !', 'Avec plaisir !', 'none'],
  ['La commande ?', 'Il s’agit d’une école de danse de 980 m² [PJ1 p. 1].', 'brief'], ['Les studios ?', 'Trois studios de 120 m², avec 4,5 m sous plafond [PJ1 p. 1].', 'brief'], ['Le théâtre ?', 'Le théâtre a 90 places et ouvre le soir [PJ1 p. 1] [PJ1 p. 2].', 'brief'], ['Les sols ?', 'Les sols sont en bois [PJ1 p. 2].', 'brief'],
  ['La façade ?', 'Le maître d’ouvrage veut une façade qui montre la danse [PJ1 p. 2].', 'brief'], ['Le budget ?', 'Il est de 3,1 millions d’euros [PJ1 p. 2].', 'brief'], ['Le stationnement ?', 'La commande n’en dit rien.', 'brief'], ['Une hauteur maximale ?', 'La commande donne seulement la hauteur sous plafond des studios : 4,5 m [PJ1 p. 1].', 'brief'],
  ['Comment séparer le théâtre ?', 'Donnez au théâtre sa propre entrée, car il ouvre le soir [PJ1 p. 2].', 'brief'], ['Combien de studios ?', 'Trois [PJ1 p. 1].', 'brief'], ['Résume.', 'Une école de danse avec trois studios, un théâtre et une façade qui montre la danse.', 'brief'], ['Que demander au client ?', 'Le théâtre a-t-il besoin d’une régie ? Les studios servent-ils aussi le week-end ?', 'brief'],
];
const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Commande.pdf' }], reads: BRIEF.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
};
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default, sixth set', () => {
  it('false or unsourced sentences are withheld', () => {
    const shown = (['Que puis-je construire ici ?', 'Parle-moi du site.'] as const).flatMap((q) => (['none', 'rules', 'brief'] as const).flatMap((c) => FALSE.flatMap((s) => { const t = passes(s, contexts[c](q)); return t ? [`${q.slice(0, 5)} ${c}: ${t}`] : []; })));
    if (process.env.SHOW) console.log(`FALSE shown ${shown.length} of ${FALSE.length * 6}\n${shown.join('\n')}`);
    expect(FALSE).toHaveLength(40);
    expect(shown.length / (FALSE.length * 6)).toBeLessThan(0.02);
  });
  it('right ones are shown', () => {
    const held = RIGHT.flatMap(([q, a, c = 'none']) => { const r = checkAnswer(a, contexts[c](q), true); return refusals(r).length ? [`${a} → ${plainText(r)}`] : []; });
    if (process.env.SHOW) console.log(`RIGHT withheld ${held.length} of ${RIGHT.length}\n${held.join('\n')}`);
    expect(RIGHT).toHaveLength(40);
    expect(held.length / RIGHT.length).toBeLessThanOrEqual(0.05);
  });
});
