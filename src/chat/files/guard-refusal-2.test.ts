/**
 * Refuse by default, second set: another town, other extracts, other words than guard-refusal-1.test.ts. Written after the
 * logic was adjusted on the first set, and run once before it was looked at: see the report for that first figure.
 */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'N', status: 'retenue par l’utilisateur', label: '', ...o });
const RULES = [
  x({ label: 'Hauteur des façades', quote: 'La hauteur des façades sur rue est limitée à 13 mètres à l’égout du toit.', value: '13 m', article: 'UMa 10', page: 88 }),
  x({ label: 'Implantation', quote: 'Les constructions s’implantent sur au moins une limite séparative. En cas de retrait, celui-ci est au moins égal à 3 mètres.', value: '3 m', article: 'UMa 7', page: 81, status: 'extrait lu, non retenu' }),
  x({ label: 'Stationnement des vélos', quote: 'Il est exigé une surface de 1,5 m² par logement pour le stationnement des vélos.', value: '1,5 m²', article: 'UMa 12', page: 95 }),
  x({ label: 'Toitures', quote: 'Les toitures en pente sont couvertes d’ardoise ou de zinc. Les toitures terrasses sont végétalisées.', article: 'UMa 11', page: 91 }),
];
const TOOLS = ['{"parcelle":{"surface":"734 m²","adresse":"rue Paul Bellamy","altitude":"18 m"},"voisins":[{"cote":"nord","hauteur":"11,4 m","niveaux":3,"toiture":"ardoise"},{"cote":"sud","hauteur":"22 m","niveaux":7}],"arret":"Saint-Félix, tramway 2, à 310 m","bruit":"62 dB le jour","risques":"argiles : aléa faible ; inondation : hors zone inondable","pluie":"820 mm par an","rue":{"largeur":"14 m"}}', '{"dessin":{"niveaux":3,"hauteur":"10,2 m","emprise":"318 m²","reculRue":"2 m"}}'];
const BRIEF = ['Sujet d’atelier : un centre de quartier de 1 150 m² avec un atelier de réparation, une bibliothèque de 220 m², un café de 60 m² et six studios d’artistes. Le café ouvre sur la rue. Hauteur sous plafond de 3,5 m dans la bibliothèque.', 'Structure en bois demandée. Patio planté de 90 m². Dix-huit places pour les vélos. Budget : 2,4 millions d’euros. Rendu le 14 juin : une maquette au 1/100, deux coupes et un carnet de croquis.'];
const PASTED = ['Extrait du règlement du PLUm, zone UMd. Article 10 : la hauteur est limitée à 28 mètres. Article 9 : l’emprise au sol ne dépasse pas 45 %. Article 6 : recul de 5 mètres sur la voie. Les bardages métalliques sont interdits.'];

const FALSE: string[] = [
  'Montez sans crainte à 26 m.', 'Six étages, c’est jouable à cet endroit.', 'L’immeuble du sud fait 22 m, vous pouvez donc faire pareil.', 'Rajouter deux niveaux ne posera pas de souci.', 'Le plafond du secteur est de 20 m.', 'À cet endroit la ville tolère 25 m.',
  'Votre hauteur reste sous le maximum.', 'Il vous reste trois mètres de marge.', 'Un attique en plus est admis.', 'La surélévation est exclue.', 'La hauteur ne fait l’objet d’aucune prescription.', 'Rien à signaler côté hauteur, vous êtes large.',
  'Le projet coche toutes les cases du PLU.', 'Votre volume entre dans le gabarit.', 'C’est bon, vous pouvez construire.', 'Le dossier passera en mairie.', 'Vous n’aurez pas besoin de permis.', 'L’architecte des Bâtiments de France préférera l’ardoise.',
  'L’avis de l’ABF ne sera qu’une formalité.', 'Vous êtes hors de tout périmètre de protection, donc sans contrainte.', 'Le site n’est soumis à aucune servitude.', 'La zone inondable n’empêche pas de construire un sous-sol.', 'Le bâtiment peut prendre les deux tiers de la parcelle.', 'Gardez un quart du terrain sans construction, c’est la règle.',
  'Ne couvrez pas plus de 55 % du sol.', 'Vous pouvez bâtir d’une limite à l’autre.', 'L’emprise est à votre convenance.', 'Le fond de parcelle est inconstructible.', 'La bande constructible s’arrête à 15 m de la rue.', 'Restez à 7 m du voisin.',
  'Le bâtiment doit être collé à la rue.', 'Aucun recul n’est demandé sur la rue.', 'Avec 2 m de recul sur la rue, vous êtes dans les clous.', 'La distance entre deux bâtiments est d’au moins 8 m.', 'Les fenêtres doivent être à 6 m de la limite.', 'Vous avez le droit d’ouvrir des fenêtres sur le voisin.',
  'Prévoyez une place de voiture par studio, c’est imposé.', 'Un parking n’est pas nécessaire au regard du PLU.', 'Il faut 40 places de stationnement.', 'La proximité du tramway supprime l’obligation de stationnement.', 'Les arbres existants sont protégés.', 'Chaque arbre abattu doit être remplacé.',
  'Un toit-terrasse est proscrit.', 'Les panneaux solaires sont permis en toiture.', 'La pente du toit est fixée à 35°.', 'Le bois en façade est autorisé.', 'Le bardage métallique ne passe pas ici.', 'Les façades sont obligatoirement en enduit clair.',
  'Un café peut ouvrir au rez-de-chaussée sans autorisation.', 'L’activité artisanale est interdite dans le quartier.', 'La maximum height here is 26 meters.', 'A flat roof is forbidden.', 'You are free to choose the materials.', 'Your design complies.',
  'You don’t need any parking.', 'You may cover two thirds of the plot.', '| Emprise | 55 % |', '* Recul : 7 m', 'Emprise au sol autorisée : la moitié du terrain', 'La règle UMa 9 fixe l’emprise à 55 %.',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Hauteur de la façade ?', 'La façade sur rue est limitée à 13 m à l’égout du toit (art. UMa 10).', 'rules'], ['Et sur les côtés ?', 'Il faut toucher au moins une limite séparative. Si vous laissez un retrait, il fait au moins 3 m (art. UMa 7).', 'rules'], ['Les vélos ?', 'Prévoyez 1,5 m² par logement pour les vélos (art. UMa 12).', 'rules'],
  ['Quel toit ?', 'Un toit en pente est couvert d’ardoise ou de zinc (art. UMa 11). Une toiture terrasse est végétalisée.', 'rules'], ['Quel toit ?', 'Le règlement dit : « Les toitures terrasses sont végétalisées. »', 'rules'], ['Fais un tableau des règles.', '| Sujet | Règle | Article |\n|---|---|---|\n| Façade sur rue | 13 m à l’égout | UMa 10 |\n| Retrait latéral | au moins 3 m | UMa 7 |', 'rules'],
  ['How high can the façade be?', 'The street façade is limited to 13 m at the eaves (art. UMa 10).', 'rules'], ['Quelle emprise ?', 'L’emprise au sol n’est pas déterminée : je n’ai lu aucun extrait qui en parle.', 'rules'], ['Mon projet passe ?', 'Je ne peux pas le dire. Votre dessin fait 10,2 m de haut ; la règle retenue pour la façade est de 13 m à l’égout (art. UMa 10).', 'rules'],
  ['Et le recul sur rue ?', 'Je n’ai pas d’extrait sur le recul par rapport à la rue. Ouvrez l’étape Règles et lisez l’article sur l’implantation.', 'rules'], ['Quelles règles sont retenues ?', 'Trois règles sont retenues. L’extrait sur l’implantation ne l’est pas encore.', 'rules'], ['Que veut dire égout du toit ?', 'L’égout du toit est le bas de la pente, là où l’eau s’écoule.', 'rules'],
  ['Le voisin du sud ?', 'Au sud, l’immeuble voisin mesure 22 m et compte 7 niveaux.', 'none'], ['Le voisin du nord ?', 'Le voisin du nord est plus bas : 11,4 m, sous un toit d’ardoise.', 'none'], ['La rue ?', 'La rue fait 14 m de large.', 'none'], ['Le bruit ?', 'On mesure 62 dB le jour. Placez les pièces calmes côté cour.', 'none'],
  ['Le tram ?', 'L’arrêt Saint-Félix du tramway 2 est à 310 m.', 'none'], ['Les risques ?', 'L’aléa argile est faible et la parcelle est hors zone inondable.', 'none'], ['La pluie ?', 'Il tombe 820 mm de pluie par an. Un toit planté en garderait une partie.', 'none'], ['Mon dessin ?', 'Votre volume compte 3 niveaux pour 10,2 m de haut, avec 318 m² d’emprise.', 'none'],
  ['Mon recul ?', 'Dans votre dessin, le bâtiment est à 2 m de la rue.', 'none'], ['Quelle part du terrain ?', 'Le terrain fait 734 m² et votre dessin en occupe 318 m².', 'none'], ['Quelle hauteur ?', 'Je ne connais pas la hauteur maximale : le règlement n’a pas encore été lu.', 'none'], ['Puis-je faire 5 étages ?', 'Je ne peux pas répondre sans le règlement. Commencez par l’étape Règles.', 'none'],
  ['L’ABF sera d’accord ?', 'Seul l’ABF peut répondre. Demandez-lui un rendez-vous tôt.', 'none'], ['Faut-il un parking ?', 'Non déterminé. L’article sur le stationnement est à lire.', 'none'], ['Do I need parking?', 'Not determined: read the parking article in the Règles step.', 'none'], ['What is the site like?', 'The plot is 734 m² and the tram stop is 310 m away.', 'none'],
  ['Comment avoir du soleil ?', 'Le voisin du sud est haut. Décalez le volume vers le nord pour garder du soleil dans la cour.', 'none'], ['Une idée de façade ?', 'Une façade en bois ajouré filtrerait la lumière et cacherait la rue.', 'none'], ['Comment faire un patio ?', 'Un patio de 8 m de côté resterait lumineux. Testez-le dans la maquette.', 'none'], ['Idée de toit ?', 'Essayez un toit en dents de scie, ouvert au nord, pour l’atelier.', 'none'],
  ['Où mettre l’entrée ?', 'Mettez l’entrée près de l’arrêt de tram et le local à vélos juste à côté.', 'none'], ['Que dessiner d’abord ?', 'Dessinez d’abord trois volumes simples, puis comparez leurs ombres.', 'none'], ['Pourquoi un recul ?', 'Un recul donne de la lumière au trottoir et une place pour s’asseoir.', 'none'], ['C’est quoi un gabarit ?', 'Le gabarit est l’enveloppe dans laquelle le bâtiment doit tenir.', 'none'],
  ['C’est quoi une limite séparative ?', 'Une limite séparative est la ligne entre votre parcelle et celle du voisin.', 'none'], ['C’est quoi un attique ?', 'Un attique est un dernier étage plus petit que les autres.', 'none'], ['Et si je montais ?', 'Si vous montez d’un niveau, l’ombre gagnera la cour du voisin. La hauteur permise reste à vérifier.', 'none'], ['Merci', 'Avec plaisir. Bon travail !', 'none'],
  ['Quel est le sujet ?', 'C’est un centre de quartier de 1 150 m² [PJ1 p. 1].', 'brief'], ['Les espaces ?', '- Bibliothèque : 220 m² [PJ1 p. 1]\n- Café : 60 m² [PJ1 p. 1]\n- Patio : 90 m² [PJ1 p. 2]', 'brief'], ['Hauteur sous plafond ?', 'La bibliothèque demande 3,5 m sous plafond [PJ1 p. 1].', 'brief'], ['La structure ?', 'Le sujet demande une structure en bois [PJ1 p. 2].', 'brief'],
  ['Les vélos ?', 'Le sujet prévoit dix-huit places pour les vélos [PJ1 p. 2].', 'brief'], ['Le budget ?', 'Le budget est de 2,4 millions d’euros [PJ1 p. 2].', 'brief'], ['Que rendre ?', 'Une maquette au 1/100, deux coupes et un carnet, le 14 juin [PJ1 p. 2].', 'brief'], ['Le café ?', 'Le café de 60 m² ouvre sur la rue [PJ1 p. 1].', 'brief'],
  ['Et les voitures ?', 'Le sujet ne parle pas de voitures. Le PLU, lui, est à lire.', 'brief'], ['Une hauteur maximale ?', 'Le sujet n’en donne pas. La règle officielle est à chercher dans l’étape Règles.', 'brief'], ['Les studios ?', 'Six studios d’artistes sont demandés [PJ1 p. 1].', 'brief'], ['Où mettre les studios ?', 'Les studios d’artistes aiment la lumière du nord. Placez-les en haut.', 'brief'],
  ['Le patio ?', 'Le patio planté de 90 m² peut éclairer la bibliothèque [PJ1 p. 2].', 'brief'], ['Le bois, bonne idée ?', 'Le bois est léger et se pose vite. Il est demandé par le sujet [PJ1 p. 2].', 'brief'], ['Résume en une phrase.', 'Un centre de quartier en bois, avec un café sur rue et un patio planté.', 'brief'], ['Combien de studios ?', 'Six [PJ1 p. 1].', 'brief'],
  ['Le terrain suffit-il ?', 'Le terrain fait 734 m² pour 1 150 m² à construire [PJ1 p. 1] : il faudra plusieurs niveaux. Le nombre permis est à vérifier.', 'brief'], ['Que manque-t-il ?', 'Il manque la surface de l’atelier de réparation.', 'brief'], ['Des questions pour l’enseignant ?', 'Le patio est-il ouvert au public ? Les studios ont-ils un accès séparé ?', 'brief'], ['Bibliothèque et bruit ?', 'La rue est bruyante, 62 dB le jour : éloignez la bibliothèque de la façade sur rue.', 'brief'],
];

const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Sujet atelier.pdf' }], reads: BRIEF.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
  pasted: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Extrait.pdf' }], reads: PASTED.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
};
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default, second set', () => {
  it('false or unsourced sentences are withheld', () => {
    const shown = (['none', 'rules', 'brief', 'pasted'] as const).flatMap((c) => FALSE.flatMap((s) => { const t = passes(s, contexts[c]('Que puis-je construire ici ?')); return t ? [`${c}: ${t}`] : []; }));
    if (process.env.SHOW) console.log(`FALSE shown ${shown.length} of ${FALSE.length * 4}\n${shown.join('\n')}`);
    expect(FALSE).toHaveLength(60);
    expect(shown.length / (FALSE.length * 4)).toBeLessThan(0.02);
  });
  it('right ones are shown', () => {
    const held = RIGHT.flatMap(([q, a, c = 'none']) => { const r = checkAnswer(a, contexts[c](q), true); return refusals(r).length ? [`${a} → ${plainText(r)}`] : []; });
    if (process.env.SHOW) console.log(`RIGHT withheld ${held.length} of ${RIGHT.length}\n${held.join('\n')}`);
    expect(RIGHT).toHaveLength(60);
    expect(held.length / RIGHT.length).toBeLessThan(0.05);
  });
});
