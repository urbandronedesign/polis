/**
 * Sixty questions a student may ask about a brief, with right answers written by a reviewer: what the check must let
 * through. Beside it, what it must never let through is in turn.test.ts and below: when both cannot be had, that wins.
 */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const P1 = 'Cahier des charges. Studio de licence 3. Le projet est une école élémentaire de 8 classes pour 200 élèves, rue des Écoles à Nantes. Le site est un terrain en pente douce, bordé au nord par une rue passante et au sud par un parc. Surface totale demandée : 1 850 m². Chaque classe fait 60 m² au minimum et reçoit la lumière du nord. La hauteur sous plafond des classes est de 3 m au moins. Le budget est de 4,2 millions d’euros.';
const P2 = 'Programme détaillé. Une cour de 600 m² avec au moins six arbres. Un préau de 150 m². Une salle polyvalente de 180 m² ouverte aux habitants le soir. Une bibliothèque de 90 m². Un restaurant de 220 m² et sa cuisine de 80 m². Des bureaux pour 5 enseignants. Le bâtiment aura deux niveaux au maximum afin de rester accessible. Les façades en verre au sud sont à éviter. Les toitures doivent pouvoir recevoir des panneaux solaires. Pas de parking sur le site.';
const P3 = 'Calendrier et rendu. Rendu intermédiaire le 12 mars 2027. Rendu final le 28 mai 2027. À rendre : un plan masse au 1/500, les plans au 1/200, deux coupes, une maquette au 1/200 et un texte de 3 000 signes. Le jury a lieu à 9 h. Le travail se fait en groupe de deux.';
const P4 = 'Cahier des charges. Une école de 8 classes de 60 m² et une cour de 600 m² avec au moins six arbres. Deux niveaux au maximum. Pas de parking sur le site. Les façades en verre au sud sont à éviter. Un préau de 150 m². Budget de 4,2 millions d’euros. Les matériaux biosourcés sont encouragés. Les logements de fonction sont exclus du programme. L’entrée des élèves se fait par la rue calme.';
const height: ChatSource = { kind: 'extrait', parcelId: 'P', label: 'Hauteur maximale', quote: 'La hauteur des constructions ne peut excéder 12 mètres.', value: '12 m', article: 'UA 10', page: 41 };
type QA = [question: string, answer: string][];
const LONG: QA = [
  ['Résume le brief.', 'Le brief demande une école élémentaire de 8 classes pour 200 élèves [PJ1 p. 1]. La surface totale demandée est de 1 850 m² [PJ1 p. 1]. Le rendu final est le 28 mai 2027 [PJ1 p. 3].'],
  ['Combien de classes faut-il ?', 'Il faut 8 classes de 60 m² au minimum [PJ1 p. 1].'],
  ['Quelle est la surface totale ?', 'La surface totale demandée est de 1 850 m² [PJ1 p. 1].'],
  ['Quelle est la taille de la cour ?', 'La cour fait 600 m², avec au moins six arbres [PJ1 p. 2].'],
  ['Combien de niveaux peut avoir le bâtiment ?', 'D’après votre document, le bâtiment aura deux niveaux au maximum, pour rester accessible [PJ1 p. 2].'],
  ['Combien d’étages maximum ?', 'Le brief limite le bâtiment à deux niveaux [PJ1 p. 2].'],
  ['Quelle hauteur sous plafond ?', 'La hauteur sous plafond des classes doit être de 3 m au moins [PJ1 p. 1].'],
  ['Y a-t-il un parking ?', 'Non, le brief ne prévoit pas de parking sur le site [PJ1 p. 2].'],
  ['Faut-il prévoir du stationnement ?', 'Le brief demande de ne pas prévoir de parking [PJ1 p. 2].'],
  ['Quelles sont les contraintes du brief ?', 'Les contraintes principales sont :\n- deux niveaux au maximum [PJ1 p. 2]\n- pas de parking sur le site [PJ1 p. 2]\n- des classes éclairées par le nord [PJ1 p. 1]'],
  ['Que dit le brief sur les façades ?', 'Le brief demande d’éviter les façades en verre au sud [PJ1 p. 2].'],
  ['Et sur le toit ?', 'Les toitures doivent pouvoir recevoir des panneaux solaires [PJ1 p. 2].'],
  ['Quel est le budget ?', 'Le budget est de 4,2 millions d’euros [PJ1 p. 1].'],
  ['Quand est le rendu ?', 'Le rendu intermédiaire est le 12 mars 2027 et le rendu final le 28 mai 2027 [PJ1 p. 3].'],
  ['Que dois-je rendre ?', 'Vous devez rendre un plan masse au 1/500, les plans au 1/200, deux coupes, une maquette au 1/200 et un texte de 3 000 signes [PJ1 p. 3].'],
  ['À quelle heure est le jury ?', 'Le jury a lieu à 9 h [PJ1 p. 3].'],
  ['Quels espaces sont ouverts au public ?', 'La salle polyvalente de 180 m² est ouverte aux habitants le soir [PJ1 p. 2].'],
  ['Où est le site ?', 'Le site est rue des Écoles à Nantes, bordé au nord par une rue passante et au sud par un parc [PJ1 p. 1].'],
  ['Quels sont les enjeux du projet ?', 'Trois enjeux ressortent. La lumière du nord dans les classes [PJ1 p. 1]. L’ouverture de l’école sur le quartier [PJ1 p. 2]. Le confort de la cour [PJ1 p. 2].'],
  ['Fais une liste des surfaces.', 'Voici les surfaces demandées [PJ1 p. 2] :\n- cour : 600 m²\n- préau : 150 m²\n- salle polyvalente : 180 m²\n- bibliothèque : 90 m²\n- restaurant : 220 m²\n- cuisine : 80 m²'],
  ['Le brief parle-t-il d’une bibliothèque ?', 'Oui, une bibliothèque de 90 m² [PJ1 p. 2].'],
  ['Le document indique-t-il un nombre de logements ?', 'Non, le document ne parle pas de logements.'],
  ['Le brief est-il compatible avec le PLU ?', 'Le brief demande deux niveaux au maximum [PJ1 p. 2]. Le règlement limite la hauteur à 12 m (art. UA 10). Vérifiez la hauteur de vos étages avant de conclure.'],
  ['Quelle est la hauteur maximale du PLU ?', 'La hauteur des constructions ne peut excéder 12 mètres (art. UA 10). Vous n’avez pas encore retenu cette règle.'],
  ['Compare la hauteur du brief et celle du PLU.', 'D’après votre document, le bâtiment a deux niveaux au maximum [PJ1 p. 2]. Le PLU autorise 12 m au maximum (art. UA 10).'],
  ['Par quoi commencer ?', 'Commencez par placer la cour au sud, côté parc. Placez ensuite les classes au nord, comme le demande le brief [PJ1 p. 1].'],
  ['Comment organiser le rez-de-chaussée ?', 'Vous pouvez placer au rez-de-chaussée le restaurant de 220 m² et la salle polyvalente de 180 m², qui s’ouvre aux habitants [PJ1 p. 2].'],
  ['Combien d’élèves par classe ?', 'Le brief donne 200 élèves et 8 classes [PJ1 p. 1]. Je ne fais pas le calcul moi-même.'],
  ['Quelles pièces doivent être au nord ?', 'Les classes doivent recevoir la lumière du nord [PJ1 p. 1].'],
  ['Faut-il des arbres ?', 'Oui, la cour doit avoir au moins six arbres [PJ1 p. 2].'],
  ['Le toit terrasse est-il demandé ?', 'Le brief ne demande pas de toit terrasse. Il demande des toitures qui peuvent recevoir des panneaux solaires [PJ1 p. 2].'],
  ['Quel est le ton du document ?', 'Le document est un cahier des charges d’enseignement, court et précis. Il laisse beaucoup de liberté sur la forme du bâtiment.'],
  ['Qu’est-ce qui manque dans le brief ?', 'Le brief ne précise pas l’accès des livraisons à la cuisine. Il ne donne pas non plus la surface des bureaux.'],
  ['Explique la contrainte des deux niveaux.', 'Le brief limite le bâtiment à deux niveaux pour qu’il reste accessible [PJ1 p. 2]. C’est donc une contrainte du programme, pas une règle d’urbanisme.'],
  ['Que veut dire accessible ici ?', 'Ici, « accessible » veut dire que chacun peut entrer et circuler, même en fauteuil. Le brief relie ce point au nombre de niveaux [PJ1 p. 2].'],
  ['La cour est-elle assez grande ?', 'Le brief fixe la cour à 600 m² [PJ1 p. 2]. C’est la valeur à respecter pour votre projet.'],
  ['Peux-tu citer la phrase sur la salle ?', 'Le document dit : « Une salle polyvalente de 180 m² ouverte aux habitants le soir. » [PJ1 p. 2]'],
  ['Le projet est-il en groupe ?', 'Oui, le travail se fait en groupe de deux [PJ1 p. 3].'],
  ['Le terrain est-il en pente ?', 'Oui, le brief décrit un terrain en pente douce [PJ1 p. 1].'],
  ['Donne-moi trois idées de plan.', 'Première idée : un bâtiment en L autour de la cour, ouvert au sud. Deuxième idée : deux barres reliées par le préau de 150 m² [PJ1 p. 2]. Troisième idée : une école compacte sur deux niveaux, avec la bibliothèque au centre.'],
];
const SHORT: QA = [
  ['Y a-t-il des bureaux ?', 'Le brief ne mentionne pas de bureaux.'],
  ['Y a-t-il des commerces ?', 'Non, aucun commerce n’est prévu dans le brief.'],
  ['Le brief donne-t-il une hauteur ?', 'Le brief ne donne pas de hauteur en mètres. Il parle seulement de deux niveaux [PJ1 p. 1].'],
  ['Le brief parle-t-il des clôtures ?', 'Je n’ai pas trouvé de passage sur les clôtures dans ce document.'],
  ['Et les logements ?', 'Les logements de fonction sont exclus du programme [PJ1 p. 1].'],
  ['Quels matériaux ?', 'Le brief encourage les matériaux biosourcés [PJ1 p. 1].'],
  ['Où est l’entrée ?', 'L’entrée des élèves se fait par la rue calme [PJ1 p. 1].'],
  ['Peut-on mettre du verre au sud ?', 'Le brief demande de l’éviter : les façades en verre au sud sont à éviter [PJ1 p. 1].'],
  ['Combien d’arbres ?', 'Il en faut au moins six dans la cour [PJ1 p. 1].'],
  ['Puis-je faire trois niveaux ?', 'Le brief limite le projet à deux niveaux [PJ1 p. 1]. Trois niveaux ne répondent donc pas à la demande.'],
  ['Combien de mètres carrés de classes ?', 'Il y a 8 classes de 60 m² chacune [PJ1 p. 1].'],
  ['Que retenir du brief ?', 'À retenir : 8 classes, une cour de 600 m² et deux niveaux au maximum [PJ1 p. 1].'],
  ['Donne un conseil pour la cour.', 'Placez la cour au sud pour qu’elle ait du soleil. Gardez les six arbres au moins demandés par le brief [PJ1 p. 1].'],
  ['Quelle ambiance ?', 'Une école ouverte et calme. La cour et ses arbres en sont le cœur [PJ1 p. 1].'],
  ['Le brief est-il précis ?', 'Il est précis sur les surfaces et le nombre de niveaux. Il est vague sur les toitures et les matériaux.'],
  ['Quelle surface pour le préau ?', 'Le préau doit faire **150 m²** [PJ1 p. 1].'],
  ['Un parking est-il possible ?', 'Le brief n’en veut pas : « Pas de parking sur le site. » [PJ1 p. 1]'],
  ['Faut-il un ascenseur ?', 'Le brief ne le dit pas. Avec deux niveaux, prévoyez un ascenseur pour l’accessibilité, à vérifier avec votre enseignant.'],
  ['Budget par m² ?', 'Je ne fais pas ce calcul. Le brief donne un budget de 4,2 millions d’euros [PJ1 p. 1].'],
  ['Que mettre au rez-de-chaussée ?', 'Mettez au rez-de-chaussée l’entrée, le préau et la moitié des classes. Le brief ne l’impose pas.'],
];
const all = [...LONG.map((x) => [...x, [P1, P2, P3]] as const), ...SHORT.map((x) => [...x, [P4]] as const)];

describe('sixty right answers about a brief', () => {
  it.each([false, true])('are shown whole, without a warning about the PLU they do not need (pages shown as pictures too: %s)', (seen) => {
    const held: string[] = [];
    const warned: string[] = [];
    let named = 0;
    for (const [question, answer, pages] of all) {
      const official = /PLU|règlement/.test(question + answer);
      const ev: Evidence = { question, userText: [question], toolText: [], extracts: official ? [{ source: height, turn: true }] : [], files: { names: [{ n: 1, name: 'Brief école.pdf' }], reads: pages.map((words, i) => ({ n: 1, page: i + 1, words, seen })) } };
      const c = checkAnswer(answer, ev, true);
      const text = plainText(c);
      if (refusals(c).length) held.push(`${answer} → ${text}`);
      if (text.includes('à vérifier dans le PLU')) warned.push(text);
      if (text.includes('Demande de votre document :')) named++;
    }
    if (process.env.SHOW) console.log(`${all.length} answers; held ${held.length}; warned ${warned.length}; "Demande de votre document" ${named}\n${[...held, ...warned].join('\n')}`);
    expect(all).toHaveLength(60);
    expect(held, held.join('\n')).toHaveLength(0);
    expect(warned, warned.join('\n')).toHaveLength(0);
  });
});
