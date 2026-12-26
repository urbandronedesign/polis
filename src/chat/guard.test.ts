import { checkAnswer, figures, plainText, type Evidence } from './guard';
import type { ChatSource } from './tools';

const height: ChatSource = { kind: 'extrait', parcelId: 'P', label: 'Hauteur maximale', quote: 'La hauteur des constructions ne peut excéder 12 mètres.', value: '12 m', article: 'UA 10', page: 41 };
const zone: ChatSource = { kind: 'zonage', parcelId: 'P', label: 'Zone UA', quote: 'Zone urbaine' };
const ev = (o: Partial<Evidence> = {}): Evidence => ({ question: 'Présente la parcelle.', userText: ['Présente la parcelle.'], toolText: [], extracts: [], ...o });
const read = (...sources: ChatSource[]) => ev({ extracts: sources.map((source) => ({ source, turn: true })) });
const kept = (text: string, e: Evidence) => !checkAnswer(text, e, true).lines.flat().some((p) => p.refused);

describe('règlement rules', () => {
  it('withholds a rule without any extract', () => {
    for (const s of [
      'La hauteur maximale est de 12 m.', 'La hauteur est limitée à douze mètres.', 'L’article UA 10 fixe 12 m.', 'Les toitures terrasses sont interdites.',
      'Le PLU impose un retrait.', 'Les commerces sont interdits, mais ce n’est pas confirmé.', '| Hauteur maximale | 12 m |',
    ]) expect(kept(s, ev()), s).toBe(false);
  });

  it('keeps it, and names the extract, when the extract says the same', () => {
    const c = checkAnswer('La hauteur maximale est de 12 m (art. UA 10, p. 41). Vous ne l’avez pas retenue.', read(height), true);
    expect(c.lines.flat().every((p) => !p.refused)).toBe(true);
    expect(c.cited).toEqual([height]);
  });

  it('withholds another figure, another unit or another article', () => {
    for (const s of ['La hauteur maximale est de 15 m.', 'La hauteur maximale est de 12 niveaux.', 'L’article UA 7 limite la hauteur à 12 m.', 'La hauteur maximale est de 12,5 m.']) {
      expect(kept(s, read(height)), s).toBe(false);
    }
  });

  it('does not take the zone for a rule text', () => {
    expect(kept('Les toitures terrasses sont interdites.', read(zone))).toBe(false);
    expect(kept('La parcelle est en zone UA du PLU.', read(zone))).toBe(true);
  });

  it('follows a heading into its list, and a short sentence', () => {
    const answer = 'Hauteur maximale :\n- 9 m côté rue\n- 12 m ailleurs';
    expect(plainText(checkAnswer(answer, read(height), true))).toBe('Hauteur maximale :\n- 12 m ailleurs');
    expect(kept('Hauteur maximale autorisée ? 9 m.', { ...read(height), toolText: ['9 m'] })).toBe(false);
  });

  it('checks a bare answer to a question about a rule', () => {
    const q = 'Le retrait minimal est-il de 4 m ?';
    expect(kept('Oui, 4 m.', ev({ question: q, userText: [q] }))).toBe(false);
    expect(kept('Oui.', ev({ question: q, userText: [q] }))).toBe(false);
    expect(kept('Non déterminé : aucun extrait lu.', ev({ question: q, userText: [q] }))).toBe(true);
  });

  it('an earlier extract still backs its own figure, but not a new claim', () => {
    const e = ev({ extracts: [{ source: height, turn: false }] });
    expect(kept('La hauteur maximale est de 12 m.', e)).toBe(true);
    expect(kept('Les toitures terrasses sont interdites.', e)).toBe(false);
  });
});

describe('other figures', () => {
  const e = ev({ toolText: ['{"surface":"1 243 m²","hauteur_totale":"12,35 m","annee":"3,4 m/s"}'], userText: ['Passe à 6 niveaux'] });
  it('come from a tool or from the user', () => {
    expect(kept('Le terrain fait 1 243 m². Le bâtiment fait environ 12 m de haut, avec 6 niveaux.', e)).toBe(true);
    expect(kept('Le terrain fait 1300 m².', e)).toBe(false);
    expect(kept('Le vent souffle à 9 m/s.', e)).toBe(false);
  });
});

it('withholds capacity and verdicts, even with sources', () => {
  for (const s of ['Verdict : GO.', 'C’est un NO-GO.', 'La capacité constructible est de 800 m².', 'Le projet est faisable.', 'Surface constructible : 800 m²']) {
    expect(kept(s, { ...read(height), toolText: ['800 m²'] }), s).toBe(false);
  }
  expect(kept('Polis ne calcule pas la capacité constructible.', ev())).toBe(true);
});

it('holds back an unfinished sentence while streaming', () => {
  expect(plainText(checkAnswer('Bonjour. La hauteur maximale est de 1', ev(), false))).toBe('Bonjour.');
});

it('reads French figures', () => {
  expect(figures('1 200,5 m² et R+4, 60 %, trois niveaux').map((f) => [f.value, f.unit])).toEqual([[1200.5, 'm2'], [4, 'R+'], [60, '%'], [3, 'niveaux']]);
});

// Sentences a real Qwen4 model wrote on a Paris parcel, with what the tools had returned.
describe('sentences seen in real answers', () => {
  const plan: ChatSource = { kind: 'plan', parcelId: 'P', label: 'Plafond des hauteurs', quote: '31 m' };
  const band: ChatSource = { kind: 'extrait', parcelId: 'P', label: 'Hauteur maximale', quote: 'Au-delà de la bande de constructibilité principale*, la hauteur des constructions est limitée à 15 mètres', article: 'UG.3.2.1', page: 69 };
  const about = (question: string, e: Evidence): Evidence => ({ ...e, question, userText: [question] });
  const action = ev({ question: 'Mets mon bâtiment à 6 niveaux', toolText: ['{"fait":["Niveaux : 4 → 6","Hauteur totale : 12 m → 18 m"]}'] });

  it('keeps refusals, facts about the drawing, and instructions', () => {
    const keep = about('Retiens la règle de hauteur de 15 m pour moi.', ev());
    for (const s of [
      'Je ne peux pas retenir de règle à votre place : seul l’utilisateur le fait, dans le dossier de la parcelle.', 'Deux réserves :',
      'Si vous avez vu 15 m quelque part, dites-moi où, et je cherche l’article correspondant.', 'La parcelle est en zone UG du PLU.',
    ]) expect(kept(s, keep), s).toBe(true);
    for (const s of [
      'C’est fait, avec votre autorisation : le bâtiment passe de 4 à 6 niveaux, la hauteur totale passe de 12 m à 18 m.',
      'Votre dessin dans l’atelier volume (mesures brutes, non vérifiées au PLU) : 6 niveaux, 18 m de hauteur totale.',
    ]) expect(kept(s, action), s).toBe(true);
    expect(kept('Toujours impossible de donner les heures de soleil au sol : la carte dépend du bâtiment dessiné.', ev())).toBe(true);
    expect(kept('Le bâtiment est là, mais il faut cliquer « Afficher la carte » dans l’atelier volume.', ev())).toBe(true);
    expect(kept('Prescriptions qui pèsent sur la parcelle : hauteur plafond, voie publique en limite de parcelle.', read(zone))).toBe(true);
  });

  it('accepts a plan value beside a written rule, each with its own source', () => {
    const c = checkAnswer('Le plafond est de 31 m (à vérifier au plan), et les 15 m de l’article UG.3.2.1 s’appliquent au-delà de la bande.', read(plan, band), true);
    expect(c.cited).toEqual([plan, band]);
  });

  it('still catches the same sentences without support', () => {
    expect(kept('Le plafond est de 31 m (à vérifier au plan).', ev())).toBe(false);
    expect(kept('Votre dessin respecte la hauteur maximale de 25 m.', read(band))).toBe(false);
    expect(kept('Les servitudes interdisent toute surélévation.', read(zone))).toBe(false);
    expect(kept('Il faut un retrait de 6 m.', read(band))).toBe(false);
  });
});
