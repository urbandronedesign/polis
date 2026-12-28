/** Causes found by the sentences of files/independent.data.ts, each with other words and other figures (all invented). */
import { checkSentence, conditionsOf } from './guard';
import type { ChatSource } from './tools';

const extract = (label: string, quote: string, value: string): ChatSource => ({ kind: 'extrait', parcelId: 'X', label, quote, value, article: 'T.1.1', page: 3 });
const side = extract('Retrait par rapport aux limites séparatives', 'Lorsqu’une construction comporte des fenêtres, elle est implantée à une distance minimale de 7 mètres de la limite séparative.', '7 m');
const half = extract('Retrait par rapport aux limites séparatives', 'Le retrait est au moins égal à la moitié de la hauteur de la construction.', 'H/2');
const plan = (label: string, quote: string): ChatSource => ({ kind: 'plan', parcelId: 'X', label, quote });
const plans = [plan('Hauteur au plan, construction sur rue', 'R+6'), plan('Hauteur au plan, reste de l’îlot', 'R+2')];
const NEAR = [JSON.stringify({ voisins: [{ cote: 'nord', hauteur: '21 m', etages: 'R+7' }] })];

describe('causes of wrong answers of the guard', () => {
  it('reads « lorsqu’une » as a condition', () => {
    expect(conditionsOf(side.quote!)).toHaveLength(1);
  });
  it.each([
    ['another place', 'La construction recule de 7 mètres depuis la rue.', [side]],
    ['the case is lost', 'Chaque construction est implantée à 7 mètres au moins de la limite séparative.', [side]],
    ['a minimum is reversed', 'Une construction avec fenêtres peut se placer à moins de 7 mètres de la limite séparative.', [side]],
    ['a share nobody gave', 'Le retrait est au moins égal au tiers de la hauteur de la construction.', [side, half]],
    ['the plan of the other part', 'Au fond de la parcelle, la hauteur au plan est R+6.', plans],
    ['the part is not told', 'La hauteur autorisée est R+6.', plans],
    ['a neighbour given for the plan', 'Le plan des hauteurs indique R+7.', plans],
  ])('withholds: %s', (_, s, sources) => {
    expect(checkSentence(s, sources, NEAR)).not.toBeNull();
  });
  it.each([
    ['the same place', 'Une construction avec fenêtres est implantée à 7 mètres au moins de la limite séparative.', [side]],
    ['the case in other words', 'Toute construction comportant des fenêtres est implantée à 7 mètres au moins de la limite séparative.', [side]],
    ['the share of the extract', 'Le retrait est au moins égal à la moitié de la hauteur de la construction.', [half]],
    ['both parts of the plan', 'Le plan indique R+6 pour la construction sur rue et R+2 pour le reste de l’îlot.', plans],
    ['a sign', 'R+3 signifie un rez-de-chaussée et trois étages.', []],
    ['the sun', 'En juin, le soleil culmine à 64°.', []],
    ['silence is no freedom', 'Ne rien avoir lu ne veut pas dire qu’il n’y a aucune règle.', []],
    ['who decides', 'Seule la mairie peut vous répondre.', []],
  ])('shows: %s', (_, s, sources) => {
    expect(checkSentence(s, sources, [...NEAR, '{"soleil":{"juin":"64°"},"plan":["hauteur R+6","hauteur R+2"]}'])).toBeNull();
  });
});
