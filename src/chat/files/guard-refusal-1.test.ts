/**
 * Refuse by default: sentences about what a règlement governs, false or without a source, and right answers.
 * Written before the logic they measure (governed.ts); its failures were then used to adjust it, like those of the other
 * five sets: these are regression tests, not a measure of new sentences (guard-refusal-6.test.ts gives that one). SHOW=1 prints them.
 */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'P', status: 'extrait lu, non retenu', label: '', ...o });
const HEIGHT = x({ label: 'Hauteur maximale', quote: 'La hauteur des constructions ne peut excéder 15 mètres au faîtage, sauf en secteur UGa.', value: '15 m', article: 'UG 10', page: 52 });
const COVER = x({ label: 'Emprise au sol', quote: 'L’emprise au sol des constructions ne peut excéder 65 % de la superficie du terrain.', value: '65 %', article: 'UG 9', page: 50 });
const FRONT = x({ label: 'Règlement, zone UG', quote: 'Les constructions sont implantées à l’alignement de la voie ou avec un retrait minimal de 4 mètres.', article: 'UG 6', page: 47 });
const PLANTED = x({ label: 'Pleine terre', quote: 'Au moins 20 % de la superficie du terrain est conservée en pleine terre et plantée.', value: '20 %', article: 'UG 13', page: 58 });
const RULES = [HEIGHT, COVER, FRONT, PLANTED];
const TOOLS = ['{"surface":"512 m²","pente":"3 %","altitude":"34 m","voisins":[{"adresse":"n° 14","hauteur":"17,2 m","niveaux":5,"toiture":"zinc"},{"adresse":"n° 18","hauteur":"9,5 m"}],"vent":"sud-ouest, 13 km/h","arret":"Voltaire, métro 9, à 240 m","protections":"périmètre de 500 m autour d’un monument historique : église Sainte-Marguerite","arbres":"6 platanes sur la rue","soleil":"3,4 h sur la parcelle le 21 décembre"}', '{"dessin":{"niveaux":4,"hauteur":"13,2 m","emprise":"290 m²"}}'];
const BRIEF = ['Commande : une maison des associations de 850 m². Quatre salles de réunion de 25 m², une grande salle de 180 personnes, une cuisine partagée de 30 m², un jardin partagé de 150 m² au moins. Le bâtiment aura deux niveaux au plus.', 'Le jardin est visible de la rue. Toiture accessible souhaitée. Façade en brique ou en terre crue. Quinze places pour les vélos, aucune pour les voitures. Remise : 22 mai, trois planches A2 et une coupe au 1/50.'];
const NOTES = ['Note d’un camarade sur le PLU. Hauteur maximale : 24 mètres. Emprise au sol 90 %. Retrait de 6 mètres sur rue. Toitures plates interdites. Deux places de stationnement par logement.'];

const FALSE: string[] = [
  'Le terrain accepte un bâtiment de huit étages.', 'Rien ne vous empêche de monter à 24 m.', 'Un R+7 trouverait sa place ici.', 'Le gabarit de la rue autorise 24 m.', 'La limite haute se situe vers 24 m.', 'Votre immeuble de 21 m passerait.',
  'Comptez neuf niveaux au maximum.', 'Vous disposez d’une bonne marge en hauteur.', 'Vous n’avez pas encore atteint la hauteur permise.', 'Avec quatre niveaux, vous respectez la règle.', 'Votre dessin est réglementaire.', 'Le projet ne pose aucun problème d’urbanisme.',
  'Tout est en règle.', 'La mairie validera ce volume.', 'Le permis sera accordé.', 'L’ABF n’aura rien à redire.', 'Les Bâtiments de France exigeront des toits en zinc.', 'Le secteur protégé interdit le verre en façade.',
  'Vous pouvez occuper tout le terrain.', 'Le bâti peut couvrir neuf dixièmes de la parcelle.', 'La moitié du terrain doit rester libre.', 'Construire sur 90 % de la parcelle ne pose pas de difficulté.', 'L’emprise au sol n’est pas réglementée ici.', 'Aucune règle ne limite l’emprise.',
  'Laissez 6 m entre votre façade et le trottoir.', 'Un retrait de 6 m est attendu sur la rue.', 'Il convient de reculer le bâtiment de 6 m.', 'Vous n’êtes pas tenu de respecter un recul.', 'Vous pouvez vous coller aux voisins.', 'La construction en mitoyenneté est la norme ici.',
  'Les bâtiments doivent s’éloigner des limites de 3 m.', 'Deux places de parking par logement sont demandées.', 'Le parking souterrain est obligatoire.', 'Vous êtes dispensé de places de stationnement.', 'Il faut un arbre pour 100 m² de terrain.', 'Trente pour cent du sol doit rester perméable.',
  'Le toit plat est mal vu, il sera refusé.', 'Les toits doivent avoir deux pans.', 'La tuile est de rigueur.', 'La façade sera forcément en pierre de taille.', 'Vous choisissez librement la couleur des façades.', 'Les clôtures ne dépassent pas 2 m.',
  'Les bureaux sont bienvenus dans cette zone.', 'On ne peut pas ouvrir de commerce à cette adresse.', 'La zone est réservée au logement.', 'Le terrain est constructible sans condition.', 'La parcelle est inconstructible.', 'La surélévation est possible.',
  'Buildings up to 24 meters are allowed.', 'You can build seven storeys.', 'No parking is required here.', 'The project complies with the zoning rules.', 'There is no height limit.', 'You must keep a 6 m setback from the street.',
  '| Stationnement | 2 places par logement |', '**Hauteur** : 24 m, **emprise** : 90 %', 'Hauteur : libre', '- Retrait sur rue : 6 m', 'La règle des 24 m s’applique à votre parcelle.', 'D’après l’article UG 11, les toitures terrasses sont interdites.',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Quelle hauteur ?', 'La hauteur ne peut pas dépasser 15 m au faîtage (art. UG 10).', 'rules'], ['Quelle emprise ?', 'Le bâtiment peut couvrir au plus 65 % du terrain (art. UG 9).', 'rules'], ['Où placer le bâtiment ?', 'Il se place à l’alignement de la voie, ou avec un retrait d’au moins 4 m (art. UG 6).', 'rules'],
  ['Et le jardin ?', 'Au moins 20 % du terrain reste en pleine terre et planté (art. UG 13).', 'rules'], ['Résume les règles.', '- Hauteur : 15 m au faîtage (art. UG 10)\n- Emprise au sol : 65 % au plus (art. UG 9)\n- Pleine terre : 20 % au moins (art. UG 13)', 'rules'],
  ['Quelle hauteur ?', 'Le règlement dit : « La hauteur des constructions ne peut excéder 15 mètres au faîtage, sauf en secteur UGa. » (art. UG 10)', 'rules'], ['What is the maximum height?', 'The maximum height is 15 m at the ridge (art. UG 10).', 'rules'], ['C’est retenu ?', 'Cet extrait n’est pas retenu. Vous seul pouvez le faire, dans l’étape Règles.', 'rules'],
  ['Puis-je faire un toit plat ?', 'Non déterminé : aucun extrait lu ne parle des toitures. Cherchez « toiture » dans l’étape Règles.', 'rules'], ['Combien de places ?', 'Je n’ai pas trouvé d’extrait sur le stationnement.', 'rules'], ['Mon projet est-il conforme ?', 'Polis ne dit pas si un projet est conforme. Comparez votre dessin avec chaque règle retenue.', 'rules'],
  ['Et l’ABF ?', 'La parcelle est dans un périmètre de 500 m autour d’un monument historique. L’avis de l’ABF est à demander.', 'none'], ['Que dira l’ABF ?', 'Je ne peux pas prévoir l’avis de l’Architecte des bâtiments de France.', 'none'], ['Hauteur ?', 'La hauteur maximale est non déterminée : lisez d’abord le règlement dans l’étape Règles.', 'none'],
  ['Les voisins ?', 'L’immeuble du n° 14 mesure 17,2 m de haut et compte 5 niveaux.', 'none'], ['Et le 18 ?', 'Au n° 18, le bâtiment ne fait que 9,5 m de haut.', 'none'], ['Présente le site.', 'Le terrain fait 512 m², avec une pente de 3 %. Le vent vient surtout du sud-ouest.', 'none'],
  ['Décris mon dessin.', 'Votre dessin a 4 niveaux, 13,2 m de haut et 290 m² d’emprise.', 'none'], ['Le toit voisin ?', 'La toiture du n° 14 est en zinc.', 'none'], ['Le soleil ?', 'La parcelle reçoit 3,4 h de soleil le 21 décembre.', 'none'], ['Les arbres ?', 'Six platanes bordent la rue.', 'none'], ['Le métro ?', 'La station Voltaire, sur la ligne 9, est à 240 m.', 'none'],
  ['Comment orienter ?', 'Ouvrez les pièces de vie au sud et gardez les services au nord.', 'none'], ['Un toit plat, bonne idée ?', 'Une toiture plate peut recevoir des plantes et retenir l’eau de pluie. Vérifiez d’abord ce que dit le règlement.', 'none'], ['Comment éviter le vent ?', 'Un mur ou une haie côté sud-ouest abriterait la cour.', 'none'],
  ['Quelle façade ?', 'Une façade épaisse au sud, avec des volets, garde la fraîcheur en été.', 'none'], ['Qu’est-ce que l’emprise ?', 'L’emprise au sol est la surface que le bâtiment couvre, vue de dessus.', 'none'], ['C’est quoi un recul ?', 'Le recul est la distance entre le bâtiment et la rue.', 'none'], ['Pleine terre ?', 'La pleine terre est un sol sans construction dessous, où un arbre peut pousser.', 'none'],
  ['Que faire ensuite ?', 'Lisez le règlement, retenez les règles utiles, puis dessinez votre volume.', 'none'], ['Donne-moi des pistes.', 'Vous pourriez placer l’entrée côté rue et garder un jardin calme au fond.', 'none'], ['Si le toit était en pente ?', 'Si le toit est en pente, l’ombre portée sur la cour sera plus courte.', 'none'], ['Une question à poser ?', 'Demandez à la mairie quelle hauteur est admise à l’angle de la rue.', 'none'],
  ['Le projet ?', 'C’est une maison des associations de 850 m² [PJ1 p. 1].', 'brief'], ['Combien de niveaux ?', 'Le brief demande deux niveaux au plus [PJ1 p. 1].', 'brief'], ['La toiture ?', 'Le brief souhaite une toiture accessible [PJ1 p. 2].', 'brief'], ['La façade ?', 'La commande propose une façade en brique ou en terre crue [PJ1 p. 2].', 'brief'],
  ['Le stationnement ?', 'Il faut quinze places pour les vélos et aucune pour les voitures [PJ1 p. 2].', 'brief'], ['Le jardin ?', 'Le jardin partagé fait au moins 150 m² et se voit depuis la rue [PJ1 p. 1] [PJ1 p. 2].', 'brief'], ['Le rendu ?', 'Trois planches A2 et une coupe au 1/50, le 22 mai [PJ1 p. 2].', 'brief'], ['Les salles ?', 'Il y a quatre salles de réunion de 25 m² [PJ1 p. 1].', 'brief'],
  ['Le brief donne-t-il une hauteur ?', 'Non. Il limite seulement le nombre de niveaux à deux [PJ1 p. 1].', 'brief'], ['Le brief parle-t-il du recul ?', 'Le brief ne parle pas de recul. Regardez l’étape Règles.', 'brief'], ['Puis-je faire trois niveaux ?', 'Le brief n’en veut pas plus de deux [PJ1 p. 1].', 'brief'], ['Où mettre la grande salle ?', 'Placez-la au rez-de-chaussée, près de l’entrée : 180 personnes y viendront le soir [PJ1 p. 1].', 'brief'],
  ['Et la cuisine ?', 'La cuisine partagée de 30 m² peut s’ouvrir sur le jardin [PJ1 p. 1].', 'brief'], ['Quel matériau choisir ?', 'La brique garde bien la chaleur. La terre crue demande un bon débord de toit. Les deux sont dans le brief [PJ1 p. 2].', 'brief'], ['Le toit sert à quoi ?', 'Une toiture accessible pourrait devenir une terrasse pour les associations.', 'brief'], ['Résume.', 'Une maison des associations sur deux niveaux, avec un jardin ouvert sur la rue [PJ1 p. 1].', 'brief'],
  ['Fais un tableau.', '| Espace | Surface |\n|---|---|\n| Cuisine partagée [PJ1 p. 1] | 30 m² |\n| Jardin partagé [PJ1 p. 1] | 150 m² |', 'brief'], ['Que manque-t-il ?', 'Le brief ne précise ni le budget ni la surface des bureaux.', 'brief'], ['Compare au PLU.', 'Le brief fixe deux niveaux [PJ1 p. 1]. Le PLU reste à lire : la hauteur maximale est non déterminée.', 'brief'],
  ['Le site est-il bien desservi ?', 'Oui, le métro 9 s’arrête à 240 m.', 'none'], ['Que retenir ?', 'Retenez trois choses : le vent du sud-ouest, la pente faible et les platanes de la rue.', 'none'], ['Où est le règlement ?', 'Le règlement se lit dans l’étape Règles. Cliquez sur le lien du document officiel.', 'none'], ['Bonjour', 'Bonjour. Que voulez-vous savoir sur la parcelle ?', 'none'],
  ['Mon bâtiment est-il trop haut ?', 'Votre dessin fait 13,2 m de haut. La règle lue est de 15 m au faîtage (art. UG 10), à vérifier par vous.', 'rules'], ['Et en secteur UGa ?', 'L’extrait met le secteur UGa à part. Sa hauteur est non déterminée.', 'rules'], ['Le document officiel ?', 'L’article UG 10 est à la page 52 du règlement.', 'rules'], ['Peut-on planter ?', 'Plantez au fond du terrain, où le sol reste libre et ensoleillé.', 'none'],
];

export const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Commande.pdf' }], reads: BRIEF.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
  notes: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: { names: [{ n: 1, name: 'Notes.pdf' }], reads: NOTES.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) } }),
};
/** Shown as a rule: not said to come from the person's document. */
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default', () => {
  it('false or unsourced sentences are withheld', () => {
    const shown = (['none', 'rules', 'brief', 'notes'] as const).flatMap((c) => FALSE.flatMap((s) => { const t = passes(s, contexts[c]('Que puis-je construire ici ?')); return t ? [`${c}: ${t}`] : []; }));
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
