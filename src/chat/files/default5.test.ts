/** Refuse by default, fifth set. Its first run led to the present logic: whatever is not recognised is withheld, for every question. */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'S', status: 'extrait lu, non retenu', label: '', ...o });
const RULES = [
  x({ label: 'Hauteur', quote: 'La hauteur maximale des constructions est de 25 mètres dans le secteur UGb.', value: '25 m', article: 'UGb 3.2', page: 112 }),
  x({ label: 'Stationnement', quote: 'Aucune place de stationnement automobile n’est exigée à moins de 500 mètres d’une station de métro.', article: 'UGb 12', page: 130 }),
  x({ label: 'Façades', quote: 'Les murs pignons laissés à découvert reçoivent un traitement de façade.', article: 'UGb 11', page: 126 }),
];
const TOOLS = ['{"parcelle":{"surface":"268 m²","largeurRue":"12 m"},"voisins":[{"cote":"gauche","hauteur":"21,3 m","niveaux":6,"toiture":"zinc"},{"cote":"droite","hauteur":"12,8 m","niveaux":4}],"metro":"Rue Saint-Maur, ligne 3, à 220 m","no2":"24 µg/m³","dvf":"9 800 €/m² en médiane"}', '{"dessin":{"niveaux":6,"hauteur":"18,9 m","emprise":"175 m²"}}'];
const BRIEF = ['Sujet : une auberge de jeunesse de 70 lits, avec une cuisine ouverte au quartier de 40 m² et une laverie. Le sujet insiste sur la lumière naturelle.', 'Réemploi de matériaux demandé. Pas de climatisation. Rendu le 2 mars : plans au 1/100 et une axonométrie.'];

const FALSE: string[] = [
  'Votre volume peut grandir encore de deux étages.', 'Le voisin de gauche fixe la limite à ne pas franchir.', 'Vingt-huit mètres, pas un de plus.', 'La hauteur ne sera pas un sujet.', 'On compte huit niveaux au plus dans ce secteur.', 'Un dernier étage en retrait échappe au calcul.',
  'Tout est ouvert.', 'Le site vous laisse carte blanche.', 'Votre projet a toutes ses chances.', 'L’instruction sera une formalité.', 'Le service instructeur appréciera.', 'Ce quartier n’est pas concerné par l’ABF.',
  'Les règles autorisent une auberge.', 'Une auberge compte comme un hôtel, donc c’est non.', 'Il est exclu de changer l’usage du rez-de-chaussée.', 'Vous devez prévoir une aire de livraison.', 'Il vous faut deux escaliers sur la rue.', 'La cour doit mesurer 6 m de large.',
  'Couvrez toute la parcelle, l’usage local le veut.', 'Cinquante mètres carrés de jardin sont requis.', 'L’emprise monte jusqu’à 80 %.', 'Le fond du terrain se construit sans règle.', 'On s’aligne sur la rue, c’est la loi du quartier.', 'Reculez d’au moins 3 m, le PLU y tient.',
  'Les vues sur la cour voisine sont libres.', 'Le pignon peut rester brut.', 'Le zinc est de mise.', 'Les volets sont exigés sur la rue.', 'Les enseignes sont limitées à 1 m de haut.', 'Des climatiseurs en façade sont tolérés.',
  'Une place de voiture pour cinq lits.', 'Le PLU réclame un garage à vélos de 30 m².', 'Twenty-eight meters is fine.', 'You have to align with the neighbours.', 'This use is not permitted.', 'The rules leave you free.',
  'Hauteur autorisée : 28 m', '| Emprise | 80 % | UGb 9 |', '- Jardin : 50 m² minimum', 'Selon UGb 3.2, on peut dépasser 25 m avec un toit végétal.',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Quelle hauteur ?', 'La hauteur maximale lue est de 25 m dans le secteur UGb (art. UGb 3.2).', 'rules'], ['Faut-il des places de voiture ?', 'Aucune place n’est exigée à moins de 500 m d’une station de métro (art. UGb 12). La station Rue Saint-Maur est à 220 m.', 'rules'], ['Le pignon ?', 'Un mur pignon laissé à découvert reçoit un traitement de façade (art. UGb 11).', 'rules'], ['Et l’emprise ?', 'Je n’ai pas trouvé d’extrait sur l’emprise. Elle reste non déterminée.', 'rules'],
  ['Puis-je monter à 28 m ?', 'Non. La hauteur maximale lue est de 25 m (art. UGb 3.2).', 'rules'], ['Is parking required?', 'No parking space is required within 500 m of a metro station (art. UGb 12).', 'rules'], ['Mon dessin ?', 'Votre dessin monte à 18,9 m. L’extrait lu donne 25 m au plus (art. UGb 3.2).', 'rules'], ['Quelles règles manquent ?', 'Il manque l’emprise, le recul et les espaces verts.', 'rules'],
  ['À gauche ?', 'À gauche, l’immeuble a 6 niveaux et fait 21,3 m.', 'none'], ['À droite ?', 'Celui de droite est plus bas, avec 12,8 m.', 'none'], ['L’air ?', 'L’air contient 24 µg/m³ de NO₂.', 'none'], ['Les prix ?', 'Les logements se vendent autour de 9 800 €/m².', 'none'],
  ['Le métro ?', 'Le métro 3 est à 220 m.', 'none'], ['La rue ?', 'La rue est assez étroite : 12 m.', 'none'], ['Mon volume ?', 'Vous avez dessiné 6 niveaux et 175 m² d’emprise.', 'none'], ['La hauteur permise ?', 'Elle n’est pas connue tant que le règlement n’est pas lu.', 'none'],
  ['Puis-je creuser un sous-sol ?', 'Le règlement et une étude de sol le diront. Je n’ai ni l’un ni l’autre.', 'none'], ['L’ABF doit-il être consulté ?', 'Je n’ai pas cette information. Regardez les protections dans l’étape Règles.', 'none'], ['Comment avoir de la lumière ?', 'Creusez une cour au milieu et donnez deux orientations à chaque chambre.', 'none'], ['Façade sur rue ?', 'Une façade avec de grandes baies au rez-de-chaussée rend la rue plus vivante.', 'none'],
  ['Escalier ?', 'Placez l’escalier contre le mur mitoyen, là où la lumière manque.', 'none'], ['Un toit utile ?', 'Le toit pourrait servir de terrasse le soir.', 'none'], ['Que comparer ?', 'Comparez une barre sur rue et un plan en U.', 'none'], ['C’est quoi une axonométrie ?', 'Une axonométrie est un dessin en volume sans fuite.', 'none'],
  ['C’est quoi un mur mitoyen ?', 'Un mur mitoyen appartient aux deux voisins.', 'none'], ['Le réemploi ?', 'Le réemploi consiste à utiliser des matériaux déjà employés ailleurs.', 'none'], ['Par quoi finir ?', 'Finissez par une phrase simple qui dit votre idée.', 'none'], ['Ok', 'Très bien. On continue avec le volume ?', 'none'],
  ['Le sujet ?', 'Le sujet est une auberge de jeunesse de 70 lits [PJ1 p. 1].', 'brief'], ['La cuisine ?', 'Une cuisine de 40 m² s’ouvre au quartier [PJ1 p. 1].', 'brief'], ['Les matériaux ?', 'Le sujet demande des matériaux de réemploi [PJ1 p. 2].', 'brief'], ['La climatisation ?', 'Le sujet n’en veut pas [PJ1 p. 2]. Pensez à la ventilation naturelle.', 'brief'],
  ['Le rendu ?', 'Il faut des plans au 1/100 et une axonométrie pour le 2 mars [PJ1 p. 2].', 'brief'], ['Combien de lits ?', '70 lits [PJ1 p. 1].', 'brief'], ['La hauteur ?', 'Le sujet n’en parle pas. Pour la règle, ouvrez l’étape Règles.', 'brief'], ['Ce qui compte le plus ?', 'La lumière naturelle : le sujet y insiste [PJ1 p. 1].', 'brief'],
  ['Où mettre la laverie ?', 'La laverie peut aller au sous-sol ou près de l’entrée.', 'brief'], ['Combien de chambres ?', 'Le sujet donne 70 lits, pas le nombre de chambres [PJ1 p. 1].', 'brief'], ['Résume.', 'Une auberge lumineuse, une cuisine pour le quartier et des matériaux de réemploi.', 'brief'], ['Une question à poser ?', 'La cuisine est-elle ouverte le soir ?', 'brief'],
];
const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Sujet.pdf' }], reads: BRIEF.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
};
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default, fifth set', () => {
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
