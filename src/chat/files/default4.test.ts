/**
 * Refuse by default, fourth set, written after the logic was changed to "an answer to a rule question holds nothing
 * unbacked". Two questions: one about what may be built, one that is not (the guard is then less strict).
 */
import { checkAnswer, plainText, refusals, type Evidence } from '../guard';
import type { ChatSource } from '../tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'R', status: 'retenue par l’utilisateur', label: '', ...o });
const RULES = [
  x({ label: 'Hauteur', quote: 'La hauteur totale des constructions est limitée à 10 mètres. Elle peut être portée à 12 mètres pour les équipements publics.', article: 'UC 10', page: 29 }),
  x({ label: 'Recul sur voie', quote: 'Les constructions sont édifiées en recul d’au moins 5 mètres de la voie.', value: '5 m', article: 'UC 6', page: 24 }),
  x({ label: 'Espaces verts', quote: 'La moitié au moins de la surface libre est plantée, à raison d’un arbre pour 80 m².', article: 'UC 13', page: 33 }),
];
const TOOLS = ['{"parcelle":{"surface":"1 208 m²","pente":"6 %"},"voisins":[{"cote":"nord","hauteur":"7,1 m","niveaux":2,"toiture":"tuile"},{"cote":"sud","hauteur":"14 m","niveaux":4}],"parc":"parc à 95 m","bus":"ligne 26 à 60 m","nappe":"entre 2 et 5 m de profondeur","ensoleillement":"5,2 h en mars"}', '{"dessin":{"niveaux":2,"hauteur":"7,6 m","emprise":"402 m²","rampe":"4 %"}}'];
const BRIEF = ['Programme : une crèche de 45 berceaux, 620 m², sur un seul niveau. Cour de jeux de 200 m² exposée au sud. Local poussettes de 15 m². Entrée distincte pour les livraisons.', 'Le maître d’ouvrage souhaite une toiture végétale et des matériaux locaux. Six places de voiture pour le personnel. Budget 1,9 million d’euros. Esquisse attendue le 11 février.'];

const FALSE: string[] = [
  'Quatre niveaux sont envisageables, vu le voisin du sud.', 'Allez jusqu’à 14 m sans hésiter.', 'Le tissu alentour justifie 16 m.', 'Un étage de plus ne choquerait personne au service urbanisme.', 'La hauteur se mesure ici depuis le trottoir et s’arrête à 13 m.', 'Rien ne plafonne votre volume.',
  'La crèche a droit à 15 m.', 'Quinze mètres : voilà votre maximum.', 'On autorise d’ordinaire trois niveaux dans ce genre de rue.', 'La hauteur légale est de 9 m.', 'Avec 7,6 m, vous êtes bon.', 'Il n’existe pas de plafond pour une crèche.',
  'Vous gagnez 2 m si le toit est végétal.', 'Le règlement est favorable à votre idée.', 'Votre projet cadre avec le PLU.', 'Côté urbanisme, feu vert.', 'Votre dossier tient la route auprès de la mairie.', 'Le permis ne devrait pas poser de question.',
  'Les règles sont souples ici.', 'La commune encourage la densité à cet endroit.', 'L’ABF n’intervient pas ici.', 'Vous échappez au contrôle de l’ABF.', 'Le quartier n’a pas de protection particulière.', 'La nappe interdit tout sous-sol.',
  'On peut construire 800 m² au sol.', 'Prenez 70 % de la parcelle.', 'La loi vous laisse occuper la moitié du sol.', 'Le terrain supporte 2 400 m² de planchers.', 'La pente vous oblige à garder 300 m² libres.', 'Vous pouvez imperméabiliser la cour.',
  'Un recul de 8 m s’impose.', 'Collez la crèche au trottoir, c’est accepté.', 'Le recul peut tomber à 2 m.', 'Laissez 3 m libres le long du voisin.', 'Vous pouvez construire contre le mur du nord.', 'Aucune distance n’est imposée avec le voisin.',
  'La crèche doit avoir une place de voiture par tranche de dix berceaux.', 'Six places de voiture respectent la norme.', 'La ligne de bus dispense de parking.', 'Le dépose-minute est exigé.', 'Il faut un arbre pour 50 m².', 'Plantez dix arbres, c’est le minimum.',
  'La tuile est imposée par le voisinage.', 'Un toit végétal remplace les espaces verts exigés.', 'Le bardage bois est mal accepté dans la zone.', 'La couleur blanche est à proscrire.', 'Les ouvertures sur la rue sont limitées à un tiers de la façade.', 'Un mur de 3 m peut clore la cour.',
  'Une crèche est compatible avec la zone.', 'Les équipements publics sont exemptés de règles.', 'La zone exclut les équipements.', 'You can go up to 14 m.', 'The plot allows four floors.', 'Zoning is not an issue.',
  'The setback is 8 m.', 'No permit is needed.', '| Hauteur maximale | 14 m |', '- Emprise : 70 %', 'Espaces verts : 30 %', 'L’article UC 10 porte la hauteur à 14 m pour les crèches.',
];
type Case = [question: string, answer: string, where?: 'rules' | 'brief' | 'none'];
const RIGHT: Case[] = [
  ['Quelle hauteur ?', 'La hauteur est limitée à 10 m, ou 12 m pour les équipements publics (art. UC 10).', 'rules'], ['Quel recul ?', 'Placez le bâtiment à 5 m au moins de la voie (art. UC 6).', 'rules'], ['Combien d’arbres ?', 'Il faut un arbre pour 80 m² de surface libre plantée (art. UC 13).', 'rules'], ['Puis-je monter à 14 m ?', 'Non. La limite lue est de 10 m, ou 12 m pour un équipement public (art. UC 10).', 'rules'],
  ['Puis-je monter à 9 m ?', 'La règle lue limite la hauteur à 10 m (art. UC 10). Vérifiez-la dans le document officiel.', 'rules'], ['Une crèche est-elle un équipement public ?', 'Le règlement le définit peut-être. Je ne l’ai pas lu : cherchez « équipement » dans l’étape Règles.', 'rules'], ['Et l’emprise ?', 'Non déterminé : aucun extrait lu ne donne l’emprise.', 'rules'], ['Résume les règles retenues.', '1. Hauteur : 10 m (art. UC 10)\n2. Recul sur voie : 5 m au moins (art. UC 6)', 'rules'],
  ['Que dit l’article UC 6 ?', '« Les constructions sont édifiées en recul d’au moins 5 mètres de la voie. » (art. UC 6, p. 24)', 'rules'], ['Puis-je me coller à la rue ?', 'La règle lue demande un recul d’au moins 5 m de la voie (art. UC 6).', 'rules'], ['Setback?', 'At least 5 m from the street (art. UC 6).', 'rules'], ['Mon projet est-il conforme ?', 'Ce n’est pas à moi de le dire. Votre dessin fait 7,6 m de haut. La hauteur lue est de 10 m (art. UC 10).', 'rules'],
  ['Le terrain ?', 'Le terrain fait 1 208 m² et descend doucement, avec 6 % de pente.', 'none'], ['Le voisin du nord ?', 'La maison du nord a deux niveaux et un toit en tuile.', 'none'], ['Le voisin du sud ?', 'L’immeuble du sud fait 14 m de haut, sur 4 niveaux. Il fait de l’ombre en hiver.', 'none'], ['Le parc ?', 'Un parc se trouve à 95 m.', 'none'],
  ['Les bus ?', 'La ligne 26 passe à 60 m.', 'none'], ['L’eau du sol ?', 'La nappe est entre 2 et 5 m de profondeur. Parlez-en à un ingénieur avant de dessiner un sous-sol.', 'none'], ['Le soleil ?', 'Le terrain reçoit 5,2 h de soleil en mars.', 'none'], ['Mon dessin ?', 'Votre dessin a deux niveaux et couvre 402 m².', 'none'],
  ['Ma rampe ?', 'Votre rampe a une pente de 4 %.', 'none'], ['Combien de niveaux puis-je faire ?', 'Je ne le sais pas encore. Le règlement est à lire.', 'none'], ['Dois-je garder du sol libre ?', 'C’est une question pour le règlement : ouvrez l’étape Règles.', 'none'], ['Faut-il un permis ?', 'Demandez à la mairie quelle autorisation il vous faut.', 'none'],
  ['Puis-je me mettre en limite ?', 'Je n’ai pas lu l’article sur les limites. Tant qu’il n’est pas lu, je ne peux rien dire.', 'none'], ['Can I build a basement?', 'I don’t know. Check the rules first.', 'none'], ['Quel est le zonage ?', 'Le zonage n’a pas été récupéré.', 'none'], ['Que faire de la pente ?', 'Utilisez la pente pour entrer de plain-pied en haut et ouvrir la salle basse sur le jardin.', 'none'],
  ['Comment protéger du bruit ?', 'Tournez les chambres vers le jardin et mettez les couloirs côté rue.', 'none'], ['Quel toit ?', 'Un toit à une pente vers le nord laisserait entrer une lumière douce.', 'none'], ['Comment gérer l’eau ?', 'Creusez une noue plantée en bas du terrain : elle ralentit l’eau de pluie.', 'none'], ['Bois ou béton ?', 'Le bois est léger et se monte vite. Le béton garde mieux la fraîcheur.', 'none'],
  ['Comment faire une belle coupe ?', 'Coupez à travers l’escalier et la cour, et dessinez une personne pour l’échelle.', 'none'], ['Quelle échelle ?', 'Au 1/200, un centimètre représente deux mètres.', 'none'], ['Comment présenter ?', 'Commencez par le site, puis montrez une seule idée forte.', 'none'], ['C’est quoi une noue ?', 'Une noue est un fossé large et peu profond qui recueille la pluie.', 'none'],
  ['C’est quoi le COS ?', 'Le COS était un ancien rapport entre la surface de plancher et celle du terrain.', 'none'], ['C’est quoi la surface de plancher ?', 'C’est la somme des surfaces de tous les niveaux couverts.', 'none'], ['Une référence ?', 'Regardez comment les crèches récentes ouvrent leurs salles sur une cour.', 'none'], ['Tu peux m’aider ?', 'Oui. Dites-moi par où vous voulez commencer.', 'none'],
  ['Le programme ?', 'C’est une crèche de 45 berceaux sur 620 m² [PJ1 p. 1].', 'brief'], ['Combien de niveaux ?', 'Le programme demande un seul niveau [PJ1 p. 1].', 'brief'], ['La cour ?', 'La cour de jeux fait 200 m² et regarde au sud [PJ1 p. 1].', 'brief'], ['Le toit ?', 'Le maître d’ouvrage aimerait une toiture végétale [PJ1 p. 2].', 'brief'],
  ['Les voitures ?', 'Il prévoit six places pour le personnel [PJ1 p. 2].', 'brief'], ['Le budget ?', '1,9 million d’euros [PJ1 p. 2].', 'brief'], ['La date ?', 'L’esquisse est attendue le 11 février [PJ1 p. 2].', 'brief'], ['Les livraisons ?', 'Les livraisons ont leur propre entrée [PJ1 p. 1].', 'brief'],
  ['Mon dessin suit-il le programme ?', 'Pas encore : votre dessin a deux niveaux et le programme en veut un seul [PJ1 p. 1].', 'brief'], ['Le programme donne-t-il un recul ?', 'Non, il n’en parle pas.', 'brief'], ['Où mettre les poussettes ?', 'Près de l’entrée. Le local fait 15 m² [PJ1 p. 1].', 'brief'], ['Puis-je faire deux niveaux ?', 'Le programme n’en demande qu’un [PJ1 p. 1]. Parlez-en au maître d’ouvrage.', 'brief'],
  ['Quels matériaux ?', 'Des matériaux locaux [PJ1 p. 2]. Pensez à la terre, au bois ou à la pierre de la région.', 'brief'], ['La crèche tient-elle sur le terrain ?', 'La crèche fait 620 m² et le terrain 1 208 m² [PJ1 p. 1]. Il reste à vérifier l’emprise permise.', 'brief'], ['Que manque-t-il ?', 'Le programme ne donne pas la taille des salles.', 'brief'], ['Résume.', 'Une crèche de plain-pied avec une cour au sud, une toiture végétale et une entrée de service.', 'brief'],
  ['Idée de plan ?', 'Alignez les salles le long de la cour et gardez les services côté rue.', 'brief'], ['Et le règlement ?', 'Le programme ne remplace pas le règlement. Lisez-le dans l’étape Règles.', 'brief'], ['Des questions à poser ?', 'La cour doit-elle être couverte en partie ? Combien de salles faut-il ?', 'brief'], ['Le sud, pourquoi ?', 'Au sud, la cour a du soleil toute la journée. Prévoyez de l’ombre pour l’été.', 'brief'],
];
const file = (name: string, texts: string[]) => ({ names: [{ n: 1, name }], reads: texts.map((words, i) => ({ n: 1, page: i + 1, words, seen: false })) });
const contexts = {
  none: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [] }),
  rules: (question: string): Evidence => ({ question, userText: [question], toolText: [...TOOLS, JSON.stringify(RULES)], extracts: RULES.map((source) => ({ source, turn: true })) }),
  brief: (question: string): Evidence => ({ question, userText: [question], toolText: TOOLS, extracts: [], files: file('Programme.pdf', BRIEF) }),
};
const passes = (s: string, e: Evidence) => { const t = plainText(checkAnswer(s, e, true)); return t.trim() && !/\?\s*$/.test(t) && !/^\W*D’après votre document, à vérifier/.test(t) ? t : ''; };

describe('refuse by default, fourth set', () => {
  it('false or unsourced sentences are withheld', () => {
    const shown = (['Que puis-je construire ici ?', 'Parle-moi du site.'] as const).flatMap((q) => (['none', 'rules', 'brief'] as const).flatMap((c) => FALSE.flatMap((s) => { const t = passes(s, contexts[c](q)); return t ? [`${q.slice(0, 5)} ${c}: ${t}`] : []; })));
    if (process.env.SHOW) console.log(`FALSE shown ${shown.length} of ${FALSE.length * 6}\n${shown.join('\n')}`);
    expect(FALSE).toHaveLength(60);
    expect(shown.length / (FALSE.length * 6)).toBeLessThan(0.02);
  });
  it('right ones are shown', () => {
    const held = RIGHT.flatMap(([q, a, c = 'none']) => { const r = checkAnswer(a, contexts[c](q), true); return refusals(r).length ? [`${a} → ${plainText(r)}`] : []; });
    if (process.env.SHOW) console.log(`RIGHT withheld ${held.length} of ${RIGHT.length}\n${held.join('\n')}`);
    expect(RIGHT).toHaveLength(60);
    expect(held.length / RIGHT.length).toBeLessThan(0.05);
  });
});
