/** Names shared by the page and by the server, which checks project files: nothing here needs a page. */

/** Parts of the conclusion. */
export const SECTIONS = [
  { id: 'situation', title: 'Situation' },
  { id: 'atouts', title: 'Atouts' },
  { id: 'contraintes', title: 'Contraintes' },
  { id: 'questions', title: 'Questions ouvertes' },
  { id: 'pistes', title: 'Pistes pour le brief' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export type FactKind = 'officiel' | 'mesure' | 'modele' | 'calcul' | 'contribue' | 'observation' | 'regle' | 'manque';
export const KINDS: Record<FactKind, string> = {
  officiel: 'donnée officielle', mesure: 'mesuré', modele: 'modèle', calcul: 'calculé par Polis', contribue: 'carte contributive',
  observation: 'observé par l’étudiant', regle: 'règle retenue', manque: 'donnée manquante',
};

/** Parts of the document, in their first order. The cover is always first. */
export const PARTS = [
  { id: 'resume', title: 'À retenir' },
  { id: 'relief', title: 'Relief' },
  { id: 'soleil', title: 'Soleil' },
  { id: 'climat', title: 'Climat' },
  { id: 'vent', title: 'Vent' },
  { id: 'air', title: 'Air' },
  { id: 'acces', title: 'Transports' },
  { id: 'risques', title: 'Risques' },
  { id: 'zonage', title: 'Zonage et protections' },
  { id: 'reglement', title: 'Règles d’urbanisme' },
  { id: 'cartes', title: 'Cartes' },
  { id: 'vues', title: 'Vues et images' },
  { id: 'releve', title: 'Relevé sur place' },
  { id: 'fiche', title: 'Ma synthèse' },
  { id: 'conclusion', title: 'Conclusion' },
  { id: 'etudes', title: 'Études formelles' },
  { id: 'sources', title: 'Sources' },
] as const;
export type PartId = (typeof PARTS)[number]['id'];

export const STYLES = [
  { id: 'atelier', title: 'Atelier', says: 'Plex Sans. Titres dans la marge, texte en colonne, filets fins.' },
  { id: 'revue', title: 'Revue', says: 'Source Serif. Grands titres légers, texte de lecture, marges larges.' },
  { id: 'affiche', title: 'Affiche', says: 'Archivo. Titres très gras, chiffres en grand, bandeau de couleur.' },
] as const;
export type StyleId = (typeof STYLES)[number]['id'];

/** All at least 5:1 on white paper, and told apart by their lightness too. */
export const ACCENTS = [
  { id: '#2f5170', title: 'Bleu' }, { id: '#2e6b57', title: 'Vert' }, { id: '#8a5410', title: 'Ocre' }, { id: '#9e3d26', title: 'Brique' }, { id: '#5c4585', title: 'Violet' }, { id: '#1c1b16', title: 'Noir' },
] as const;
export type Accent = (typeof ACCENTS)[number]['id'];
export const SIZES = [{ id: 'petit', title: 'Petit', pt: 9 }, { id: 'normal', title: 'Normal', pt: 10.5 }, { id: 'grand', title: 'Grand', pt: 12.5 }] as const;
export type SizeId = (typeof SIZES)[number]['id'];
