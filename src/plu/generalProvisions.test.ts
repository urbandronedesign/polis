import { expect, it } from 'vitest';
import { generalArticleAt, generalArticles } from './generalProvisions';

/** Short extracts with the line breaks and page headers of the PDF: PLUm of Nantes Métropole (6 February 2026), PLU of Paris (December 2025). */
const NANTES = `4.2 Les autres dispositions communes à toutes les zones .......... 32
\fPLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT32
4.2 Les autres dispositions communes à toutes les zones
Les règles formulées ci-après s’appliquent à l’ensemble
des zones et secteurs de zones du présent règlement,
sauf indication contraire.
\fB.1.2 Hauteur* et volumétrie des
constructions*
B.1.2.1 Hauteur des constructions
Les deux indications peuvent se cumuler.
\f5. LES DISPOSITIONS APPLICABLES AUX ZONES À RISQUES
NATURELS
ARTICLE B.1 – Hauteur et volumétrie des
constructions
Lorsque le niveau du rez-de-chaussée a été rehaussé
\f1.1 Dispositions applicables à la zone UM
B.1.2.1 Hauteur des constructions*
La hauteur maximale est définie au plan des hauteurs`;

const PARIS = `PARTIE 2 : DISPOSITIONS GÉNÉRALES
APPLICABLES À L’ENSEMBLE DU
TERRITOIRE COUVERT PAR LE PLU ... 20
\fPLU DE PARIS 20 / 250 DÉCEMBRE 2025
PARTIE 2 : DISPOSITIONS GÉNÉRALES
APPLICABLES À L’ENSEMBLE DU
TERRITOIRE COUVERT PAR LE PLU
\fII. APPLICATION DU RÈGLEMENT AUX CONSTRUCTIONS
EXISTANTES
II.3 Reconstruction à l’identique
En application de l’article L. 111-15 du code de l’urbanisme
\fIV. DÉFINITIONS
Les termes définis ci-après sont identifiés dans le règlement par un astérisque
\fPARTIE 3 : RÈGLEMENTS DES ZONES
UG.3.2.1 Limitation générale`;

const at = (text: string, words: string) => generalArticleAt(generalArticles(text), text.indexOf(words));

it('names the article and the part, since the zones use the same numbers (Nantes)', () => {
  expect(at(NANTES, 'Les deux indications')).toMatchObject({ ref: 'B.1.2.1 des dispositions communes à toutes les zones (1re partie, 4.2)', page: 3 });
});

it('gives no article to the preamble, the risk areas or the zones', () => {
  for (const w of ['Les règles formulées', 'Lorsque le niveau', 'La hauteur maximale est définie']) expect(at(NANTES, w), w).toBeUndefined();
});

it('reads the roman numbering of Paris, definitions included, and stops at the zones', () => {
  expect(at(PARIS, 'En application')).toMatchObject({ ref: 'II.3 des dispositions générales (partie 2)', page: 3 });
  expect(at(PARIS, 'Les termes définis')?.ref).toMatch(/^IV /);
  expect(at(PARIS, 'UG.3.2.1')).toBeUndefined();
});

it('says nothing of a document it does not know, or whose part has no printed end', () => {
  expect(generalArticles('DISPOSITIONS GÉNÉRALES\nB.1.2.1 Hauteur des constructions\nTexte')).toEqual([]);
  expect(generalArticles(NANTES.slice(0, NANTES.indexOf('5. LES')))).toEqual([]);
});
