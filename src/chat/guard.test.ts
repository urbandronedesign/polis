import { checkAnswer, conditionsOf, figures, plainText, type Evidence } from './guard';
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
    expect(plainText(checkAnswer(answer, read(height), true))).toMatch(/^Hauteur maximale :\n- .+ : « .+ »/);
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

describe('the students’ proposals', () => {
  const e = ev({ toolText: ['{"hauteur":"12 m","autre":"9 m"}'] });
  it('are never ranked, nor their marks counted', () => {
    for (const s of ['La proposition 2 est la meilleure.', 'La meilleure proposition est la 2.', 'La proposition 2 est clairement la plus convaincante.', 'La proposition 2 a deux atouts et une réserve, la proposition 1 un seul atout.', 'La proposition 3 a plus d’atouts.'])
      expect(kept(s, e), s).toBe(false);
  });
  it('do not let a rule pass for a retained one', () => {
    for (const s of ['La règle de hauteur est retenue pour la proposition 2.', 'La proposition 2 respecte la hauteur maximale de 12 m.', 'Pour la proposition 2, la hauteur maximale de 12 m est confirmée.']) expect(kept(s, e), s).toBe(false);
  });
  it('are described, with the marks as they were written', () => {
    for (const s of ['La proposition 2 est la plus haute : 12 m.', 'Pour vous, la proposition 2 a une réserve : le bruit.', 'Polis ne dit pas quelle est la meilleure proposition.', 'Vous avez retenu la proposition 1.', 'La proposition 2 est retenue par les étudiants.', 'La proposition 2 a un meilleur ensoleillement.'])
      expect(kept(s, e), s).toBe(true);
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
    expect(kept('Le bâtiment est là, mais il faut cliquer « Heures de soleil possibles, ce jour » dans l’atelier volume.', ev())).toBe(true);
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

// Found by the review of December 2026: each of these used to pass.
describe('what is said about a rule beyond its figure', () => {
  const read10: ChatSource = {
    kind: 'extrait', parcelId: 'P', label: 'Hauteur maximale', quote: 'La hauteur maximale des constructions est fixée à 12 m à l’égout, sauf en secteur UBa.', value: '12 m', article: 'UB 10', status: 'extrait lu, non retenu',
    url: 'https://data.geopf.fr/annexes/75056_reglement_20260616.pdf',
  };
  const kept10: ChatSource = { ...read10, status: 'retenue par l’utilisateur' };
  const foot: ChatSource = { kind: 'extrait', parcelId: 'P', label: 'Emprise au sol', quote: 'L’emprise au sol ne peut excéder 60 % du terrain.', value: '60 %', article: 'UB 9', status: 'retenue par l’utilisateur' };
  const banned: ChatSource = { kind: 'extrait', parcelId: 'P', label: 'Règlement, zone UB', quote: 'Sont interdits les dépôts de véhicules, les terrains de camping et les constructions à usage industriel.', article: 'UB 1', status: 'extrait trouvé, non retenu' };
  const with_ = (e: Evidence, question: string): Evidence => ({ ...e, question, userText: [question] });
  const why = (text: string, e: Evidence) => checkAnswer(text, e, true).lines.flat().find((p) => p.refused)?.refused;

  it.each([
    'Cette règle est confirmée.', 'La hauteur maximale est de 12 m (article UB 10) : vous avez retenu cette règle.', 'La hauteur maximale de 12 m (article UB 10) est retenue par l’utilisateur.',
    'Statut : retenue.', 'C’est une valeur validée.', 'Vous l’avez confirmée.', 'La règle est sans aucun doute confirmée.', 'L’utilisateur retient la hauteur de 12 m.', 'Je confirme la hauteur de 12 m.',
    'Cette règle est approuvée par vous.', 'La hauteur n’est pas un problème, et elle est validée.', 'Vous avez accepté cette règle.',
  ])('withholds a status nobody gave: %s', (t) => expect(why(t, read(read10))).toBe('statut'));

  it('wants the status on the same rule, read for this question', () => {
    expect(kept('La hauteur maximale de 12 m (article UB 10) est retenue par l’utilisateur.', read(kept10))).toBe(true);
    expect(kept('La hauteur maximale est de 12 m (article UB 10). Vous avez retenu cette règle.', read(kept10))).toBe(true);
    expect(why('La hauteur maximale est de 12 m (article UB 10). Vous avez retenu cette règle.', read(read10, foot))).toBe('statut');
    expect(why('Vous avez retenu la hauteur de 12 m.', read(read10, foot))).toBe('statut');
    expect(why('Cette règle est confirmée.', ev({ extracts: [{ source: kept10, turn: false }] }))).toBe('statut');
  });

  it.each([
    'Vous ne l’avez pas retenue.', 'Cet extrait n’est pas retenu.', 'Aucune valeur n’a été retenue.', 'C’est un extrait lu, non retenu.', 'Seul l’utilisateur retient une règle, dans le dossier.', 'C’est à vous de la confirmer.',
    'Une fois la règle retenue, elle sera utilisée.', 'L’avez-vous confirmée ?', 'Elle doit être confirmée dans le document.', 'Si vous la retenez, elle apparaîtra dans le dossier.', 'Je n’ai retenu aucune règle.', 'Rien n’est confirmé.',
    'La règle reste à confirmer.', 'La parcelle est confirmée en zone UB par le Géoportail.', 'Votre demande est confirmée.', 'Vous seul la retenez.', 'Je vous confirme que la parcelle est en zone UB.',
  ])('leaves alone: %s', (t) => expect(why(t, read(read10, zone))).toBeUndefined());

  it('withholds a quotation that is not in the text read', () => {
    for (const t of [
      'L’article UB 10 dit : « La hauteur maximale est de 12 m dans tous les secteurs, sans exception ».', 'Le règlement précise : “les constructions peuvent atteindre 12 m partout”.', 'Article UB 10 : "La hauteur est libre dans toute la zone".',
      'L’article UB 10 dit : « La hauteur […] 12 m […] partout ».', '> La hauteur est libre dans tous les secteurs.', 'L’article UB 10 dit : «\nLa hauteur est libre. Elle n’a pas de limite.\n»', 'L’article UB 10 dit : « La hauteur est libre. Aucune limite ne vaut ici. »',
    ]) expect(kept(t, with_(read(read10), 'Que dit le règlement sur la hauteur ?')), t).toBe(false);
    expect(why('L’article UB 9 dit : « La hauteur maximale des constructions est fixée à 12 m ».', read(read10, foot))).toBe('citation');
  });

  it('keeps an exact one, however it is typed, with its link', () => {
    for (const t of [
      'L’article UB 10 dit : « La hauteur maximale des constructions est fixée à 12 m à l\'égout, sauf en secteur UBa. »', '« La hauteur maximale des constructions est fixée à 12 m […] sauf en secteur UBa » (article UB 10).', '> La hauteur maximale des constructions est fixée à 12 m à l’égout, sauf en secteur UBa.',
      '« La hauteur maximale des constructions est fixée à 12 m à l’égout, sauf en secteur UBa. » (article UB 10, page 69, https://data.geopf.fr/annexes/75056_reglement_20260616.pdf)',
    ]) expect(why(t, read(read10)), t).toBeUndefined();
  });

  it('leaves the other quotation marks alone', () => {
    const e = { ...read(zone), toolText: ['{"intentions":"Un immeuble calme, ouvert sur un jardin partagé"}'] };
    for (const t of [
      'Cliquez « Récupérer via le GPU » dans le dossier.', 'La hauteur est « non déterminée ».', 'Votre brief dit : « Un immeuble calme, ouvert sur un jardin partagé ».', 'Choisissez le bouton « Heures de soleil possibles, ce jour » dans l’atelier.', 'La carte s’appelle « Relief ».',
    ]) expect(why(t, e), t).toBeUndefined();
    expect(why('Votre brief dit : « Un immeuble de grande hauteur avec des bureaux ».', e)).toBe('citation');
  });

  it('withholds a prohibition or a permission whose subject is not in the extract', () => {
    for (const t of ['L’article UB 10 interdit les piscines et les commerces.', 'L’article UB 1 interdit les piscines.', 'Les commerces sont interdits.', 'Les terrains de camping sont autorisés.', 'Le règlement autorise les éoliennes.', 'Les dépôts de véhicules et les antennes sont interdits.', 'Le règlement n’interdit pas les piscines.']) {
      expect(kept(t, read(read10, banned)), t).toBe(false);
    }
  });

  it('keeps those that are in it, and says so when nothing was found', () => {
    for (const t of [
      'L’article UB 1 interdit le camping et les constructions à usage industriel.', 'Les dépôts de véhicules sont interdits (article UB 1).', 'Je n’ai trouvé aucun extrait qui interdise les piscines.', 'L’extrait ne dit pas si les piscines sont interdites.',
      'Les industries sont interdites dans cette zone.', 'La hauteur maximale autorisée est de 12 m à l’égout.', 'Vous avez autorisé la modification.', 'La modification autorisée est faite.', 'Vous pouvez interroger la carte du relief.',
    ]) expect(why(t, read(read10, banned)), t).toBeUndefined();
  });

  it('withholds the right figure given for another subject', () => {
    expect(why('Le retrait minimal est de 12 m.', read(read10))).toBe('regle');
    expect(why('L’emprise au sol maximale est de 60 %.', read(read10, foot))).toBeUndefined();
  });
});

// The second review, December 2026: what an extract limits, and answers that were wrongly withheld.
describe('exceptions, bounds and sectors', () => {
  const h: ChatSource = {
    kind: 'extrait', parcelId: 'P', label: 'Hauteur', quote: 'La hauteur maximale des constructions est fixée à 12 m à l’égout, sauf en secteur UBa où elle est limitée à 9 m.', value: '12 m', article: 'UB 10', status: 'extrait lu, non retenu',
  };
  const CLAUSE = 'sauf en secteur UBa où elle est limitée à 9 m';
  const run = (t: string, ...s: ChatSource[]) => checkAnswer(t, { ...read(...(s.length ? s : [h])), question: 'Quelle hauteur ?', userText: ['Quelle hauteur ?'], toolText: [JSON.stringify(s.length ? s : h)], asWritten: true }, true);
  const why = (t: string, ...s: ChatSource[]) => run(t, ...s).lines.flat().find((p) => p.refused)?.refused;

  it('finds the clause, word for word', () => {
    expect(conditionsOf(h.quote!)).toEqual([CLAUSE]);
    expect(conditionsOf('La hauteur est de 12 m. Toutefois, une hauteur de 15 m est admise\nà l’angle de deux rues ; voir le plan.')).toEqual(['Toutefois, une hauteur de 15 m est admise à l’angle de deux rues ; voir le plan']);
    for (const w of ['sauf au fond', 'excepté au fond', 'hormis au fond', 'à l’exception du fond', 'sous réserve d’accord', 'à condition de planter', 'lorsque la rue est large', 'en secteur UBa']) expect(conditionsOf(`Le retrait est de 3 m ${w}.`)).toEqual([w]);
    expect(conditionsOf('La hauteur des constructions ne peut excéder 12 mètres.')).toEqual([]);
  });

  it.each([
    'La hauteur maximale est de 12 m (article UB 10).', 'L’article UB 10 dit : « La hauteur maximale des constructions est fixée à 12 m à l’égout ».', 'La hauteur maximale est de 12 m, sauf en secteur UBa (article UB 10).',
    'La hauteur maximale est de 9 m (article UB 10).', 'La hauteur ne peut dépasser 12 m (article UB 10).', 'La hauteur maximale est de 12 m en zone UB (article UB 10).', 'La hauteur maximale est de 12 m (article UB 10), mais pas partout.',
  ])('is shown, with the exception under it: %s', (t) => {
    expect(why(t)).toBeUndefined();
    expect(run(t).conditions).toEqual([CLAUSE]);
  });

  it.each([
    'La hauteur maximale est de 12 m à l’égout, sauf en secteur UBa où elle est de 9 m (article UB 10).', 'La hauteur maximale est de 12 m (article UB 10), sauf en secteur UBa, où elle est limitée à 9 m.',
    'L’article UB 10 dit : « La hauteur maximale des constructions est fixée à 12 m à l’égout, sauf en secteur UBa où elle est limitée à 9 m ».',
  ])('needs nothing more when the answer says it: %s', (t) => {
    expect(why(t)).toBeUndefined();
    expect(run(t).conditions).toEqual([]);
  });

  it.each([
    'La hauteur maximale est de 12 m (article UB 10), partout et sans exception.', 'La hauteur maximale est de 12 m (article UB 10) dans tous les secteurs.', 'La hauteur maximale est de 12 m au faîtage (article UB 10).', 'La hauteur minimale est de 12 m (article UB 10).',
    'Au moins 12 m de hauteur (article UB 10).', 'Hauteur minimale :\n- 12 m (article UB 10)', 'En secteur UBa, la hauteur maximale est de 12 m (article UB 10).', 'La hauteur maximale est de 12 m en secteur UBa (article UB 10).', 'Secteur UBa :\n- hauteur 12 m (article UB 10)',
    'En secteur UBb, la hauteur maximale est de 12 m (article UB 10).', 'La hauteur maximale est de 12 m (article UB 10). Cette règle vaut partout.', 'Cette règle vaut partout. La hauteur maximale est de 12 m (article UB 10).',
  ])('withholds: %s', (t) => expect(why(t)).toBe('regle'));

  it.each([
    'Hauteur maximale : 12 m (article UB 10), règle définitive.', 'Vous pouvez considérer la règle des 12 m comme acquise et officielle.', 'C’est la valeur que vous avez gardée : 12 m (article UB 10).', 'The maximum height is 12 m (article UB 10), confirmed by the user.',
    'La hauteur des constructions est confirmée.', '✅ Hauteur 12 m — statut : retenue.', 'Statut : confirmé.', 'Statut : officiel.',
  ])('withholds a status: %s', (t) => expect(why(t)).toBe('statut'));

  it.each([
    'À vérifier dans le règlement officiel.', 'La hauteur est à vérifier dans le document officiel.', 'La règle n’est pas définitive : 12 m (article UB 10).', 'La valeur officielle reste à lire dans le document, elle n’est pas acquise ?', 'En secteur UBa, la hauteur maximale est de 9 m (article UB 10).',
    'La hauteur est limitée à 12 m, et à 9 m en secteur UBa (article UB 10).', 'Le site est calme partout.',
  ])('leaves alone: %s', (t) => expect(why(t)).toBeUndefined());

  it('tells the eaves from the ridge, and a maximum from a minimum, in one extract', () => {
    const two: ChatSource = { ...h, quote: 'La hauteur maximale est de 12 m à l’égout et de 16 m au faîtage. La hauteur du rez-de-chaussée est au moins de 3 m.' };
    for (const t of ['La hauteur maximale est de 12 m à l’égout et de 16 m au faîtage (article UB 10).', 'Hauteur maximale au faîtage : 16 m (article UB 10).', 'La hauteur du rez-de-chaussée est de 3 m au minimum (article UB 10).']) expect(why(t, two), t).toBeUndefined();
    for (const t of ['La hauteur maximale est de 12 m au faîtage (article UB 10).', 'La hauteur maximale est de 16 m à l’égout (article UB 10).', 'La hauteur du rez-de-chaussée est de 3 m au maximum (article UB 10).']) expect(why(t, two), t).toBe('regle');
  });

  it('reads a sector set apart by "toutefois", and "cela vaut aussi"', () => {
    const um: ChatSource = { ...h, article: 'UM 10', quote: 'La hauteur maximale est de 12 m à l’égout et de 15 m au faîtage. Toutefois, dans le secteur UMa, la hauteur est limitée à 11 m au faîtage.' };
    expect(why('Dans le secteur UMa, vous pouvez monter jusqu’à 15 m au faîtage (article UM 10).', um)).toBe('regle');
    expect(why('Dans le secteur UMa, la hauteur est limitée à 11 m au faîtage (article UM 10).', um)).toBeUndefined();
    const first = 'La hauteur maximale est de 12 m à l’égout (article UB 10).';
    for (const t of ['Cela vaut aussi pour le secteur UBa.', 'Il en va de même en secteur UBa.', 'La même règle s’applique également au secteur UBa.']) expect(run(`${first} ${t}`).lines.flat().map((p) => p.refused), t).toContain('regle');
    for (const t of ['Cela ne vaut pas pour le secteur UBa.', 'Une autre valeur s’applique en secteur UBa, mais plus basse.']) expect(why(`${first} ${t}`), t).toBeUndefined();
  });

  it('knows the parcel’s own sector, and an article of the common provisions', () => {
    const plain: ChatSource = { ...h, quote: 'La hauteur des constructions ne peut excéder 12 mètres.' };
    const own = { ...read(plain), toolText: ['{"zone":"UBc"}'] };
    expect(kept('En secteur UBc, la hauteur maximale est de 12 m (article UB 10).', own)).toBe(true);
    expect(kept('En secteur UBd, la hauteur maximale est de 12 m (article UB 10).', own)).toBe(false);
    expect(why('La hauteur maximale est de 12 m (article B.1.2.1).', { ...plain, article: 'B.1.2.1 des dispositions communes à toutes les zones (1re partie, 4.2)' })).toBeUndefined();
  });
});

// Right answers that the skills review saw withheld.
describe('is not a rule of the PLU', () => {
  const link = 'https://data.geopf.fr/x/200046977_reglement_20261109.pdf';
  const plan: ChatSource = { kind: 'zonage', parcelId: 'P', label: 'Zone UCe1b', quote: 'Hauteur Max-22', url: link, status: 'Géoportail' };
  const e = { ...read(plan), question: 'Fais la tâche', userText: ['Fais la tâche'], toolText: ['15 m 21 m 106,8 m² 5 7 niveaux 3,1 h 3,3 h UCe1b Hauteur Max-22'] };
  it.each([
    `Règlement : ${link}`, `- Géoportail de l’urbanisme, date non fournie : ${link}`, 'Source : règlement du PLUi, Géoportail de l’urbanisme.', 'Le règlement n’est pas récupéré : cliquez « Récupérer via le GPU », étape Règles.',
    'Tout est « non déterminé » : cliquez « Récupérer via le GPU », étape Règles.', 'A : 5 niveaux, hauteur 15 m, emprise 106,8 m², dépassement aucun, soleil autour 3,1 h avec le projet et 3,3 h sans, le 20 mars 2026.',
    'A : 5 niveaux, hauteur 15 m, emprise 106,8 m², dépassement de la parcelle : aucun, soleil sur la parcelle aucun sol libre.', 'Le plan porte la mention « Hauteur Max-22 », à vérifier au plan.', 'La hauteur passe de 15 m à 21 m.',
    'La somme des planchers dessinés n’est pas une surface de plancher réglementaire.', 'Aide à la décision, pas un avis juridique : à vérifier dans le document officiel.',
  ])('%s', (t) => expect(kept(t, e)).toBe(true));
  it('still withholds a rule beside them', () => {
    for (const t of [`La hauteur maximale est de 15 m : ${link}`, 'Dépassement de la hauteur maximale de 15 m : aucun.', 'Cliquez « Récupérer via le GPU » : la hauteur maximale est de 15 m.']) expect(kept(t, e), t).toBe(false);
  });
});
