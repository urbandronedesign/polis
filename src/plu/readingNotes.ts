/**
 * How to read the règlement of a town, for a model that is about to quote it. Short form of
 * skills/lire-un-plu/references: a method, never a rule and never a figure. The value always comes from an extract
 * with its article, page and link.
 */

const NOTES: Record<string, string> = {
  DU_75056: 'Zone UG : plusieurs limites de hauteur se cumulent (plafond au plan, HMC, gabarit sur rue, limites de propriété) ; aucune n’est la hauteur à elle seule. Un filet de couleur au plan remplace le gabarit calculé sur la largeur de la voie. Les « dispositions particulières applicables dans certains secteurs » ne valent que dans ces secteurs. Les espaces libres sont une formule, pas de la pleine terre.',
  DU_200046977: 'Les valeurs sont dans des tableaux par secteur : une colonne pour la bande principale, une pour la bande secondaire. « Hauteur graphique » veut dire : voir le plan. La hauteur de façade ne compte pas le dernier niveau (VETC). Le retrait est une fraction de la hauteur, avec un minimum et un maximum.',
  DU_64102: '« Zone UB (sauf UBc…) » exclut les secteurs entre parenthèses : leur règle est plus bas. Dans une liste, chaque valeur va avec le secteur écrit devant elle. Une règle de secteur à plan de masse ne vaut que pour ce site.',
  DU_244400404: 'Chaque règle a deux moitiés : l’article de la zone et l’article de même numéro dans la 1re partie, 4.2. La zone 1AU suit la zone U du même nom. Un sous-secteur remplace son secteur. Hauteurs (pièce 4-2-3) et places par logement (4-2-5-1) sont au plan : la hauteur de l’îlot et celle de la ligne sur rue comptent toutes les deux. Dire toujours la bande (principale, secondaire) ou le côté (rue, jardin). Pas d’article d’emprise au sol en zones UM, UE, US. La part de pleine terre est une part du coefficient de biotope.',
};

/** Null when nobody has read this document yet: the general method still applies. */
export const readingNotes = (partition: string | undefined): string | null =>
  (partition && NOTES[partition] ? `Méthode de lecture, pas une règle : ${NOTES[partition]}` : null);

export const NOTED = Object.keys(NOTES);
