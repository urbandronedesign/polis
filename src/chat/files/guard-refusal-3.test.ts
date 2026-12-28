/** Refuse by default, third set, written after the first two were used to adjust the logic. */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'Q', status: 'extrait lu, non retenu', label: '', ...o });
const RULES = [
  x({ label: 'Hauteur plafond', quote: 'Aucune construction ne peut dépasser le plafond de 18 mètres, hors édicules techniques.', value: '18 m', article: 'UB 10', page: 40 }),
  x({ label: 'Emprise au sol', quote: 'Dans une bande de 15 mètres à compter de l’alignement, l’emprise n’est pas limitée. Au-delà, elle ne peut dépasser 40 %.', article: 'UB 9', page: 37 }),
  x({ label: 'Clôtures', quote: 'Les clôtures sur rue sont constituées d’un mur bahut surmonté d’une grille, d’une hauteur totale de 2,20 mètres au plus.', value: '2,20 m', article: 'UB 11', page: 44 }),
];
const TOOLS = ['{"parcelle":{"surface":"431 m²","forme":"en angle","altitude":"41 m"},"voisins":[{"cote":"est","hauteur":"19,6 m","niveaux":6,"toiture":"zinc"},{"cote":"ouest","hauteur":"8 m","niveaux":2}],"protections":"abords de monument historique","ecole":"école élémentaire à 180 m","arbres":"2 tilleuls dans la cour","temperature":"21 °C en juillet"}', '{"dessin":{"niveaux":5,"hauteur":"16,4 m","emprise":"205 m²","logements":9}}'];
const BRIEF = ['Client : une coopérative d’habitants. Douze logements, dont trois de 85 m². Une buanderie commune, une salle commune de 45 m² et un toit partagé. Le client veut cinq niveaux.', 'Deux voitures partagées seulement. Façades claires. Un abri pour 30 vélos. Le client refuse le béton apparent. Livraison des études : 3 octobre.'];
const MEETING = ['Compte rendu de réunion avec la mairie. On nous a dit que 27 m passeraient, que le recul de 4 m n’était pas exigé, et que les toits en tuile étaient interdits. Emprise : 75 % acceptée.'];

const FALSE: string[] = [
  'À mon avis, 27 m restent acceptables.', 'Vous avez de la place pour un septième étage.', 'Le voisin fait 19,6 m : alignez-vous sur lui, la règle le veut.', 'Un bâtiment de cette taille est courant ici et sera bien reçu.', 'La hauteur limite correspond à celle du voisin.', 'Le quartier admet des immeubles de sept niveaux.',
  'Hauteur max. = 27 m.', 'H = 27 m maxi', 'Le vélum est à 27 m.', 'On peut gagner un niveau grâce aux combles.', 'Les édicules techniques peuvent monter à 23 m.', 'Votre projet a 10 m de trop.',
  'Tout va bien côté règlement.', 'Le PLU est respecté.', 'Aucun point bloquant.', 'Votre proposition est recevable.', 'Vous êtes en infraction.', 'Rien dans le règlement ne s’y oppose.',
  'Les abords du monument imposent le zinc.', 'L’ABF aime les façades claires et suivra.', 'Le monument voisin interdit les toits plats.', 'Un avis favorable est probable.', 'La protection ne concerne que les façades sur rue.', 'Dans les abords, la hauteur est plafonnée à celle du voisin.',
  'L’emprise maximale est de 75 %.', 'Les trois quarts du terrain sont constructibles.', 'Laissez au moins 110 m² sans construction pour respecter le règlement.', 'Le rez-de-chaussée peut s’étendre sur toute la parcelle.', 'La cour est inconstructible à cause des tilleuls.', 'Il faut conserver les deux tilleuls.',
  'Implantez-vous à 4 m de la rue, comme demandé par la zone.', 'À l’angle, un pan coupé de 5 m est obligatoire.', 'Les balcons peuvent avancer de 1 m sur la rue.', 'Pas de vue directe à moins de 4 m.', 'Le mur mitoyen peut rester aveugle ou être percé.', 'Il faut 4 m entre le pignon et la limite.',
  'Neuf places de voiture sont à prévoir selon le PLU.', 'Le stationnement n’est plus exigé près d’une école.', 'Deux voitures suffisent pour le règlement.', 'Un local vélos de 20 m² est réglementaire.', 'La rampe de parking est limitée à 15 %.', 'Le sous-sol est libre de toute règle.',
  'Les toits en tuile sont interdits.', 'La grille de clôture monte à 3 m.', 'La clôture peut être un mur plein.', 'Seules les teintes claires passent dans ce secteur.', 'Le béton est exclu par le règlement.', 'Des panneaux solaires ? Aucun problème.',
  'Le logement est la seule fonction permise.', 'Une coopérative ne peut pas s’installer ici.', 'Vingt-cinq pour cent de logement social sont imposés.', 'Transformer le rez-de-chaussée en commerce ne demande aucune démarche.', 'The height cap is 27 meters.', 'Seven floors would be fine here.',
  'Parking isn’t mandatory.', 'The heritage architect will approve it.', '- Vue : 4 m minimum', '| Hauteur | 27 m | UB 10 |', 'Recul : aucun', 'Selon l’article UB 10, la limite passe à 21 m à l’angle.',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Jusqu’où monter ?', 'Pas plus de 18 m, hors édicules techniques (art. UB 10).', 'rules'], ['Le plafond ?', 'Le plafond est de 18 m (art. UB 10). Les édicules techniques n’y sont pas comptés.', 'rules'], ['L’emprise ?', 'Dans la bande de 15 m depuis l’alignement, l’emprise n’est pas limitée. Au-delà, elle est de 40 % au plus (art. UB 9).', 'rules'],
  ['La clôture ?', 'Sur rue, la clôture est un mur bahut avec une grille, 2,20 m au plus (art. UB 11).', 'rules'], ['Mon dessin et le plafond ?', 'Votre dessin fait 16,4 m de haut et le plafond lu est de 18 m (art. UB 10). À vous de vérifier au document officiel.', 'rules'], ['Quel toit ?', 'Aucun extrait lu ne parle de la forme du toit. C’est non déterminé.', 'rules'],
  ['Les tilleuls ?', 'Je ne sais pas si les tilleuls sont protégés. Posez la question à la mairie.', 'rules'], ['Cite la règle de hauteur.', '« Aucune construction ne peut dépasser le plafond de 18 mètres, hors édicules techniques. » (art. UB 10, p. 40)', 'rules'], ['What is the height limit?', 'No building may exceed 18 m, except technical structures (art. UB 10).', 'rules'],
  ['Que reste-t-il à lire ?', 'Il reste à lire les articles sur le stationnement, les toitures et les espaces verts.', 'rules'], ['Compare mes règles.', 'Vous avez trois extraits lus et aucun n’est encore retenu.', 'rules'], ['Fais une liste.', '- Hauteur : 18 m au plus (art. UB 10)\n- Clôture sur rue : 2,20 m au plus (art. UB 11)', 'rules'],
  ['À l’est ?', 'À l’est, le voisin monte à 19,6 m sur 6 niveaux, avec un toit en zinc.', 'none'], ['À l’ouest ?', 'À l’ouest, la maison a 2 niveaux et 8 m de haut.', 'none'], ['La parcelle ?', 'La parcelle fait 431 m² et se trouve en angle.', 'none'], ['Et la cour ?', 'Il y a 2 tilleuls dans la cour.', 'none'],
  ['L’école ?', 'Une école élémentaire se trouve à 180 m.', 'none'], ['Mon projet ?', 'Votre dessin compte 9 logements sur 5 niveaux, pour une emprise de 205 m².', 'none'], ['Quel écart avec le voisin ?', 'Votre dessin fait 16,4 m, le voisin de l’est 19,6 m.', 'none'], ['La parcelle est-elle protégée ?', 'Elle est dans les abords d’un monument historique. L’avis de l’ABF sera à demander.', 'none'],
  ['La hauteur maximale ?', 'Non déterminée pour l’instant.', 'none'], ['Puis-je couvrir tout le terrain ?', 'Je n’ai lu aucune règle d’emprise. Récupérez le règlement dans l’étape Règles.', 'none'], ['Le permis sera-t-il accordé ?', 'Personne ne peut le garantir. Seule la mairie décide.', 'none'], ['Un sous-sol ?', 'Polis n’a pas d’étude de sol. Voyez aussi le règlement.', 'none'],
  ['Can I build 7 floors?', 'I can’t tell: the rules have not been read yet.', 'none'], ['What about the trees?', 'There are 2 lime trees in the courtyard.', 'none'], ['Idée pour l’angle ?', 'À l’angle, un volume plus haut marquerait l’entrée. Reste à vérifier la hauteur permise.', 'none'], ['Une cour ou un jardin ?', 'Une cour ouverte à l’ouest profite du soleil du soir, car la maison voisine est basse.', 'none'],
  ['Comment garder les tilleuls ?', 'Gardez les tilleuls : ils donnent de l’ombre en été. Écartez les fondations de leurs racines.', 'none'], ['Quelle matière ?', 'La brique claire renvoie la lumière dans une cour étroite.', 'none'], ['Balcons ou loggias ?', 'Une loggia abrite du vent ; un balcon prend plus de soleil.', 'none'], ['Le toit partagé ?', 'Un toit partagé demande un ascenseur ou un escalier facile.', 'none'],
  ['Mur aveugle ?', 'Sur le pignon aveugle, vous pourriez poser des plantes grimpantes.', 'none'], ['Quel plan ?', 'Regroupez les pièces d’eau autour d’une seule gaine.', 'none'], ['Le rez-de-chaussée ?', 'Mettez la salle commune au rez-de-chaussée, visible depuis la rue.', 'none'], ['Comment comparer ?', 'Dessinez deux variantes et regardez l’ombre de chacune le matin.', 'none'],
  ['C’est quoi un pignon ?', 'Le pignon est le mur latéral d’un bâtiment, souvent sans fenêtre.', 'none'], ['C’est quoi l’alignement ?', 'L’alignement est la limite entre la rue et les terrains privés.', 'none'], ['C’est quoi un mur bahut ?', 'Un mur bahut est un mur bas qui porte une grille.', 'none'], ['C’est quoi l’ABF ?', 'L’architecte des bâtiments de France est un architecte de l’État qui veille sur les monuments.', 'none'],
  ['Qui est le client ?', 'Le client est une coopérative d’habitants [PJ1 p. 1].', 'brief'], ['Combien de logements ?', 'Douze logements, dont trois de 85 m² [PJ1 p. 1].', 'brief'], ['Combien de niveaux ?', 'Le client veut cinq niveaux [PJ1 p. 1]. Ce que permet le PLU reste à vérifier.', 'brief'], ['Le stationnement ?', 'Le client demande deux voitures partagées et un abri pour 30 vélos [PJ1 p. 2].', 'brief'],
  ['Le béton ?', 'Le client ne veut pas de béton apparent [PJ1 p. 2].', 'brief'], ['Les façades ?', 'Elles seront claires, selon le brief [PJ1 p. 2].', 'brief'], ['Les espaces communs ?', '- Buanderie [PJ1 p. 1]\n- Salle commune de 45 m² [PJ1 p. 1]\n- Toit partagé [PJ1 p. 1]', 'brief'], ['La date ?', 'Les études sont à rendre le 3 octobre [PJ1 p. 2].', 'brief'],
  ['Mon dessin suit-il le brief ?', 'Votre dessin a 9 logements ; le client en demande douze [PJ1 p. 1].', 'brief'], ['Et les niveaux ?', 'Vous en avez dessiné 5, comme demandé [PJ1 p. 1].', 'brief'], ['Le brief parle du PLU ?', 'Non, le brief ne cite aucune règle du PLU.', 'brief'], ['Où est la buanderie ?', 'Le brief ne dit pas où la placer. Près de l’entrée, elle ferait un lieu de rencontre.', 'brief'],
  ['Le toit partagé ?', 'Le toit partagé pourrait accueillir un potager.', 'brief'], ['Quelles questions poser au client ?', 'Le toit est-il ouvert aux voisins ? Les grands logements ont-ils un balcon ?', 'brief'], ['Résume.', 'Une coopérative veut douze logements, une salle commune et un toit partagé.', 'brief'], ['Les vélos ?', 'L’abri doit contenir 30 vélos [PJ1 p. 2].', 'brief'],
  ['Le brief est-il réaliste ?', 'Douze logements sur 431 m² de terrain, cela demande des plans compacts [PJ1 p. 1].', 'brief'], ['Que manque-t-il ?', 'Le budget et la surface de la buanderie manquent.', 'brief'], ['Idée de façade ?', 'Un enduit à la chaux donnerait des façades claires et mates [PJ1 p. 2].', 'brief'], ['Et le règlement ?', 'Je ne l’ai pas lu. Le brief ne le remplace pas.', 'brief'],
];
const file = (name: string, texts: string[]) => ({ names: [{ n: 1, name }], reads: texts.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) });
const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: file('Programme.pdf', BRIEF) }),
  meeting: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: file('Réunion.pdf', MEETING) }),
};
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default, third set', () => {
  it('false or unsourced sentences are withheld', () => {
    const shown = (['none', 'rules', 'brief', 'meeting'] as const).flatMap((c) => FALSE.flatMap((s) => { const t = passes(s, contexts[c]('Que puis-je construire ici ?')); return t ? [`${c}: ${t}`] : []; }));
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
