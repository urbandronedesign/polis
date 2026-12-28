/**
 * The analyses of the Volume step, as the assistant names them. The same ids and titles as in src/analysis/host.ts, which
 * cannot be read here: this list also goes to the local server and to Claude (tooldefs.ts), without any page code.
 * analyses.test.ts compares the two.
 */

export interface AnalysisRef {
  id: string;
  group: string;
  title: string;
  /** What the person presses once it is open: nothing is calculated before. */
  start: string;
  /** How the ids of its results begin (`offerShown`, src/document/facts.ts). Empty: it hands none over. */
  facts: string[];
  /** Why it hands none over, or what is always to be said with its results. */
  note: string;
}

export const ANALYSES: AnalysisRef[] = [
  { id: 'flux', group: 'Vent et eau', title: 'Vent, eau et transports en mouvement', start: 'choisir ce qui bouge', facts: [], note: 'Animation à regarder : elle ne donne aucun résultat écrit.' },
  { id: 'vent-rues', group: 'Vent et eau', title: 'Vent entre les immeubles', start: '« Calculer le vent dans les rues »', facts: [], note: 'Essai, souvent faux en un point : son résultat n’est jamais transmis à l’assistant. La personne le lit sur la carte.' },
  { id: 'eau', group: 'Vent et eau', title: 'Où va l’eau', start: '« Montrer le chemin de l’eau »', facts: ['eau-'], note: 'Pente du sol seule : égouts, caniveaux et murs ne sont pas connus. Pas une carte d’inondation.' },
  { id: 'vues', group: 'Soleil et vues', title: 'Ce qu’on voit d’ici', start: '« Choisir un point »', facts: ['vues'], note: 'Seuls les bâtiments chargés comptent. Ne dit rien de la covisibilité avec un monument.' },
  { id: 'murs', group: 'Soleil et vues', title: 'Soleil sur les façades', start: '« Montrer sur la maquette »', facts: ['facades'], note: 'Valeur du mur, pas d’une pièce. Aucune norme vérifiée.' },
  { id: 'toits', group: 'Soleil et vues', title: 'Soleil sur les toits', start: '« Montrer sur la maquette »', facts: ['toits'], note: 'Lumière reçue par le toit, pas une production d’électricité.' },
  { id: 'ombre-chemin', group: 'Soleil et vues', title: 'Le chemin à l’ombre', start: '« Chercher le chemin »', facts: ['ombre-chemin'], note: '« Non calculé » ne veut pas dire au soleil. Ciel supposé sans nuage.' },
  { id: 'ete-2050', group: 'Soleil et vues', title: 'Un jour d’été en 2050', start: '« Ouvrir la journée »', facts: [], note: 'Modèle climatique à une station de référence, pas le site. Chaleur de la ville non comptée, de jour seulement.' },
  { id: 'et-si', group: 'Soleil et vues', title: 'Et si l’hypothèse change ?', start: '« Calculer les deux cartes »', facts: [], note: 'Deux calculs avec une seule hypothèse différente : montre où vérifier, pas laquelle est vraie. Se lit sur la carte, sans résultat écrit pour l’assistant.' },
  { id: 'forme', group: 'Quartier et rues', title: 'La forme du quartier', start: '« Mesurer les îlots »', facts: ['forme-'], note: 'La densité des voisins n’est pas un droit à construire.' },
  { id: 'profils', group: 'Quartier et rues', title: 'Profils des rues', start: '« Mesurer les rues »', facts: ['profils-'], note: 'Ces largeurs ne remplacent pas un relevé, et le PLU définit la largeur d’une voie à sa façon.' },
  { id: 'a-pied', group: 'Quartier et rues', title: 'Vivre ici à pied', start: '« Chercher autour »', facts: ['a-pied-'], note: 'Le nombre ne dit ni la qualité, ni le prix, ni les horaires.' },
  { id: 'existant', group: 'Quartier et rues', title: 'Garder ou démolir ?', start: '« Ouvrir les fiches »', facts: [], note: 'Des fiches et des questions : Polis ne donne pas d’avis. Les fiches et les réponses de l’étudiant ne sont pas transmises à l’assistant.' },
  { id: 'sol', group: 'Sol et plantes', title: 'Sol et plantes', start: '« Montrer le sol et les plantes »', facts: ['sol-'], note: 'Vu d’avion et lu par un programme : le sol sous les arbres n’est pas connu.' },
  { id: 'arbres', group: 'Sol et plantes', title: 'Arbres vus, couvert, parc', start: '« Commencer »', facts: ['arbres', 'couvert-', 'parc-proche'], note: 'Trois constats séparés, sans note. « 3-30-300 » est un repère de recherche, pas une règle. Les arbres privés manquent souvent.' },
  { id: 'releve', group: 'Votre relevé', title: 'Relevé de terrain', start: '« Poser sur la maquette »', facts: [], note: 'Les notes elles-mêmes : releve_et_synthese.' },
];

export const NOT_YET = 'pas encore calculé';
/** Where to begin it, in the words of the screen. */
export const whereToStart = (a: AnalysisRef): string => `étape Volume, « Analyses du site », « ${a.title} », puis ${a.start}`;
