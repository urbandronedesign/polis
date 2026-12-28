/** The « Conclusion » side of the window: what is sent and where, the draft, its checks, the person's own words and their agreement. */

import { getSettings } from '../config';
import { LlmError } from '../chat/llm';
import { agree, agreed, checked, choice, providerOf, refresh, type Choice } from '../chat/providers';
import { mayShare, share } from '../chat/share';
import { DISCLAIMER } from '../plu/rules';
import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import { keepFocus } from '../ui/keepfocus';
import { WHY, type Sentence } from './check';
import { blocks, factLines, isEmpty, look, mention, readyToAccept, runDraft, withDraft, withText, type Conclusion, type DraftOptions, type Looked } from './draft';
import { buildFacts, KINDS, renumber, type Fact, type Shown, type StudentWork } from './facts';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import { SECTIONS, type SectionId } from './sections';

export interface Held { dossier: ParcelDossier; site: SiteData | null; shown: Shown[]; student: StudentWork & { failed: number } }
export interface ConclusionSide { side: HTMLElement; main: HTMLElement; draw(): void; write(only?: SectionId): void; close(): void }

/** Tokens sent to a paid service from this window, since Polis was opened. */
let spent = 0;
const n = (v: number) => v.toLocaleString('fr-FR');
const HINT: Record<SectionId, string> = {
  situation: 'Où est la parcelle ? Quelle surface, quel terrain ?', atouts: 'Qu’est-ce qui aide un projet ici ?', contraintes: 'Qu’est-ce qui le limite, ou demande une vérification ?',
  questions: 'Que ne savez-vous pas encore ?', pistes: 'Que faudrait-il étudier dans le projet ?',
};

export function createConclusion(o: { held(): Held; get(): Conclusion; set(c: Conclusion): void; say(text: string): void }): ConclusionSide {
  let running: AbortController | null = null;
  let editing: SectionId | null = null;
  /** What is being typed in that part: the side is drawn again while the model writes. */
  let words = '';
  /** New versions waiting to be compared with what is there. */
  const waiting = new Map<SectionId, { list: Sentence[]; facts: Fact[]; model: string; at: string }>();
  const removed = new Map<SectionId, Sentence[]>();
  let trouble: HTMLElement | null = null;
  let progress = '';
  let by = '';
  const side = el('div', { class: 'doc-side' });
  const main = el('div', { class: 'doc-text' });
  const button = (label: string, run: () => void, cls = 'btn', off = false) => el('button', { class: cls, type: 'button', disabled: off, onclick: run }, label);

  const factsNow = (notes = true): Fact[] => {
    const h = o.held();
    return renumber(buildFacts({ dossier: h.dossier, site: h.site, shown: h.shown, student: notes ? h.student : null }), o.get().facts);
  };

  // --- sending -----------------------------------------------------------------

  const card = (label: string, ...inside: (Node | null)[]) => { trouble = el('div', { class: 'chat-ask doc-ask', role: 'group', 'aria-label': label }, ...inside); draw(); trouble.querySelector('button')?.focus(); trouble.scrollIntoView({ block: 'nearest' }); };
  const drop = () => { trouble = null; };

  function askAgreement(c: Choice, only?: SectionId): void {
    const { options } = o.get();
    card('Accord avant l’envoi sur internet',
      el('p', { class: 'eyebrow' }, 'Avant le premier envoi. Rien n’est encore parti'),
      el('strong', {}, `${c.name} répond sur internet, chez ${c.who}.`),
      el('ul', {},
        el('li', {}, 'Les faits de la liste partent chez ce service : parcelle, données du site, règles retenues avec leur citation. Dans l’assistant, le même accord vaut aussi pour vos questions et ce qu’il lit : adresse, brief, dessin, extraits du règlement.'),
        el('li', {}, `${options.notes ? 'Vos notes de relevé et votre synthèse partent aussi.' : 'Si vous cochez « Avec mes notes et ma synthèse », elles partent aussi.'} N’y laissez pas de nom ni de donnée personnelle.`),
        el('li', {}, 'Avec « Autre version », le texte actuel de cette partie part aussi.'),
        el('li', {}, 'Le titre, vos prénoms, le cours et le logo de la couverture ne partent pas.'),
        el('li', {}, `Chaque brouillon est payant, sur votre compte ${c.who}. Polis s’arrête à ${n(getSettings().chatLimit)} jetons.`),
        c.provider === 'anthropic' ? el('li', {}, 'Anthropic garde les échanges un certain temps (30 jours pour certains modèles) : voir ses conditions.') : null),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Envoyer les faits sur internet, à ${c.name}`, () => { agree(c); if (options.notes) share(c.to); drop(); void write(only, c); }),
        button('Ne pas envoyer', () => { drop(); draw(); })));
  }

  /** `seen`: what the person had under their eyes when they asked. Another destination asks again. */
  async function write(only?: SectionId, seen = choice()): Promise<void> {
    if (running) return;
    drop();
    if (!seen) return card('Choisir un modèle', el('p', {}, 'Choisissez un modèle en bas à gauche, dans la barre de l’assistant, puis demandez de nouveau.'), el('div', { class: 'actions' }, button('Compris', () => { drop(); draw(); })));
    const stop = (running = new AbortController());
    progress = 'Vérification du modèle…';
    draw();
    try {
      await refresh().catch(() => {});
      const c = await checked(seen);
      stop.signal.throwIfAborted();
      // The student's own words are agreed to apart, as in the assistant.
      if (!agreed(c) || (o.get().options.notes && !mayShare(c.to))) return askAgreement(c, only);
      if (c.to !== seen.to) {
        return card('La destination a changé', el('p', { class: 'eyebrow' }, 'La destination a changé. Rien n’est encore parti là'), el('strong', {}, `Envoyer maintenant à ${c.name} (${c.goes}) ?`),
          el('div', { class: 'actions' }, deliberate(el('button', { class: 'btn primary', type: 'button' }, 'Envoyer là'), `Envoyer à ${c.name}, ${c.goes}`, () => { drop(); void write(only, c); }), button('Ne pas envoyer', () => { drop(); draw(); })));
      }
      const { options } = o.get();
      const facts = factsNow(options.notes);
      const asked = Math.ceil(factLines(facts).length / 3) + 2500;
      if (c.cloud && spent + asked > getSettings().chatLimit) throw new LlmError('credit', `Limite de ${n(getSettings().chatLimit)} jetons atteinte. Elle se change dans les Réglages de l’assistant.`);
      const before = only ? o.get().sections.find((s) => s.id === only)!.text : undefined;
      progress = 'Le modèle lit les faits…';
      draw();
      const got = await runDraft({ facts, options, llm: providerOf(c.provider, c.address).chat(c.model), signal: stop.signal, only, before, onProgress: (p) => { progress = p.written ? `Le modèle écrit… ${n(p.written)} caractères` : 'Le modèle réfléchit…'; tell(); } });
      if (c.cloud) spent += got.usage.input + got.usage.output;
      const at = new Date().toISOString();
      const kept = Object.fromEntries(Object.entries(got.sections).filter(([, l]) => l.some((s) => !s.refused))) as typeof got.sections;
      const fresh: typeof got.sections = {};
      for (const [id, list] of Object.entries(got.sections) as [SectionId, Sentence[]][]) {
        removed.set(id, list.filter((s) => s.refused));
        if (!kept[id]) continue;
        if (o.get().sections.find((s) => s.id === id)!.text.trim()) waiting.set(id, { list, facts, model: c.name, at });
        else fresh[id] = list;
      }
      if (Object.keys(fresh).length) o.set(withDraft(o.get(), fresh, facts, c.name, at));
      const out = [...removed.values()].flat().length;
      const left = Object.keys(kept).length;
      o.say(!left ? 'Aucune phrase du modèle ne s’appuie sur les faits : rien n’a été gardé.' : `Brouillon prêt.${out ? ` ${out} phrase${out > 1 ? 's' : ''} retirée${out > 1 ? 's' : ''} par Polis.` : ''}${got.cut ? ' Le modèle s’est arrêté avant la fin.' : ''}`);
      if (!left) card('Rien à garder', el('p', {}, 'Aucune phrase du modèle ne s’appuie sur les faits : rien n’a été gardé. Essayez un autre modèle, ou écrivez vous-même.'), el('div', { class: 'actions' }, button('Fermer', () => { drop(); draw(); })));
    } catch (e) {
      if (stop.signal.aborted) { o.say('Rédaction arrêtée.'); return; }
      const m = e instanceof LlmError ? e.message : `Le modèle n’a pas répondu (${(e as Error).message}).`;
      card('Erreur', el('p', {}, m), el('div', { class: 'actions' }, button('Réessayer', () => void write(only)), button('Fermer', () => { drop(); draw(); })));
    } finally {
      if (running === stop) running = null;
      progress = '';
      draw();
    }
  }
  const status = el('p', { class: 'srcline', role: 'status' });
  const tell = () => { status.textContent = progress; };

  // --- the left side -------------------------------------------------------------

  function drawSide(facts: Fact[]): void {
    const c = o.get();
    const h = o.held();
    const to = choice();
    const set = (options: Partial<DraftOptions>) => { o.set({ ...c, options: { ...c.options, ...options } }); draw(); };
    const pick = <K extends 'length' | 'tone'>(name: string, key: K, all: [DraftOptions[K], string][]) => el('div', { class: 'doc-field', role: 'group', 'aria-label': name }, el('span', {}, name),
      el('div', { class: 'cm-tabs' }, ...all.map(([v, t]) => el('button', { class: c.options[key] === v ? 'btn on' : 'btn', type: 'button', 'aria-pressed': String(c.options[key] === v), disabled: !!running, onclick: () => set({ [key]: v } as Partial<DraftOptions>) }, t))));
    const notes = el('input', { type: 'checkbox', checked: c.options.notes, disabled: !!running, onchange: () => set({ notes: notes.checked }) });
    const mine = h.student.notes.length + h.student.points.length;
    const missing = facts.filter((f) => f.kind === 'manque').length;
    const sent = factsNow(c.options.notes);
    const wasOpen = !!side.querySelector<HTMLDetailsElement>('.doc-sent')?.open;
    side.replaceChildren(...[
      el('p', {}, 'Le modèle ne reçoit que les faits que Polis possède. Polis compare ensuite chaque phrase avec ces faits, et retire celles qui n’y sont pas.'),
      pick('Longueur', 'length', [['courte', 'Courte'], ['page', 'Une page']]),
      pick('Ton', 'tone', [['simple', 'Simple'], ['professionnel', 'Professionnel']]),
      el('label', { class: 'cm-field' }, notes, `Avec mes notes et ma synthèse (${mine})`),
      h.student.failed ? el('p', { class: 'missing' }, 'Une partie de vos notes n’a pas pu être lue : elle n’est pas dans les faits.') : null,
      el('div', { class: `doc-goes${to?.cloud ? ' net' : ''}` }, el('span', { class: 'eyebrow' }, 'Envoi à'), el('strong', {}, to ? to.name : 'Aucun modèle choisi'), el('span', {}, to ? to.goes : 'à choisir dans la barre de l’assistant')),
      el('div', { class: 'actions' }, running ? button('Arrêter', () => running?.abort()) : button(isEmpty(c) ? 'Rédiger la conclusion' : 'Proposer un autre brouillon', () => void write(), 'btn primary')),
      status, trouble,
      el('details', { class: 'rule doc-sent', open: wasOpen }, el('summary', {}, el('span', {}, `Voir ce qui part (${sent.length} faits)`)), el('pre', { class: 'doc-facts', tabindex: 0 }, factLines(sent))),
      missing ? el('p', { class: 'srcline' }, `${missing} donnée${missing > 1 ? 's' : ''} manquante${missing > 1 ? 's' : ''} : la conclusion doit le dire, pas les deviner.`) : null,
    ].filter((x): x is HTMLElement => !!x));
    tell();
  }

  // --- the text --------------------------------------------------------------------

  /** Words typed and not saved yet are never dropped: closing, or going to another part, keeps them. */
  function keepWords(): void {
    const id = editing;
    editing = null;
    if (id && words !== o.get().sections.find((x) => x.id === id)!.text) o.set(withText(o.get(), id, words, factsNow()));
  }
  const change = (id: SectionId, text: string) => { o.set(withText(o.get(), id, text, factsNow())); draw(); };
  const note = el('p', { class: 'doc-fact', role: 'status', hidden: true });
  const showFact = (f: Fact, after: HTMLElement) => {
    note.hidden = false;
    note.replaceChildren(el('strong', {}, `[${f.n}] `), `${f.text} `, el('span', { class: 'muted' }, `${KINDS[f.kind]} · ${f.source}${f.date ? ` · ${f.date}` : ''}`));
    after.append(note);
  };

  function sentence(s: Looked['sentences'][number], sectionId: SectionId, facts: Fact[], box: HTMLElement): HTMLElement {
    const body = s.text.replace(/\s*\[[\d, ]+\](?=\s*[.?]?$)/, '');
    const why = s.refused ? `${WHY[s.refused]}${s.detail ? ` : « ${s.detail} »` : ''}` : s.doubts.join(' ; ');
    return el('div', { class: `doc-s${s.open ? ' open' : ''}` },
      el('p', {}, body, ...s.cites.map((k) => { const f = facts.find((x) => x.n === k); return f ? el('button', { class: 'doc-n', type: 'button', 'aria-label': `Fait ${k}`, onclick: () => showFact(f, box) }, String(k)) : null; })),
      ...(s.conditions ?? []).map((x) => el('p', { class: 'chat-condition' }, `L’extrait comporte une exception ou une condition : « ${x} »`)),
      s.open ? el('div', { class: 'doc-why' }, el('span', {}, `À relire : ${why}.`),
        blocks(s) ? null : button('Garder', () => { o.set({ ...o.get(), seen: [...o.get().seen, s.text] }); draw(); }),
        deliberate(button('Supprimer', () => {}), `Supprimer cette phrase : « ${body.length > 140 ? `${body.slice(0, 140)}…` : body} »`, () => change(sectionId, dropSentence(o.get().sections.find((x) => x.id === sectionId)!.text, s.text)))) : null);
  }
  const compared = (title: string, list: Sentence[], ...actions: HTMLElement[]) => el('div', { class: 'doc-version' }, el('p', { class: 'eyebrow' }, title), el('p', {}, list.map((s) => s.text).join(' ')), el('div', { class: 'actions' }, ...actions));

  function part(s: Looked, facts: Fact[]): HTMLElement {
    const c = o.get();
    const { title } = SECTIONS.find((x) => x.id === s.id)!;
    const kept = c.sections.find((x) => x.id === s.id)!;
    const box = el('section', { class: 'doc-part', 'aria-label': title });
    const head = el('div', { class: 'doc-part-head' }, el('h3', {}, title), el('div', { class: 'actions' },
      editing === s.id ? null : button(kept.text.trim() ? 'Modifier' : 'Écrire moi-même', () => { keepWords(); editing = s.id; words = o.get().sections.find((x) => x.id === s.id)!.text; draw(); main.querySelector('textarea')?.focus(); }),
      button(kept.text.trim() ? 'Autre version' : 'Rédiger', () => void write(s.id), 'btn', !!running)));
    box.append(head);
    const next = waiting.get(s.id);
    if (editing === s.id) {
      const area = el('textarea', { class: 'inp doc-edit', rows: 7, maxlength: 6000, 'aria-label': title, placeholder: HINT[s.id], oninput: () => { words = area.value; } });
      area.value = words;
      box.append(area, el('p', { class: 'srcline' }, 'Les numéros entre crochets renvoient aux faits. Gardez-les : ils donnent les sources dans le document.'),
        el('div', { class: 'actions' }, button('Enregistrer', () => { editing = null; change(s.id, area.value); }, 'btn primary'), button('Annuler', () => { editing = null; draw(); })));
    } else if (next) {
      const good = next.list.filter((x) => !x.refused);
      box.append(el('div', { class: 'doc-compare' },
        compared('Votre texte actuel', s.sentences, button('Garder l’actuel', () => { waiting.delete(s.id); draw(); })),
        compared(`Nouvelle version (${next.model})`, good, deliberate(button('Prendre la nouvelle', () => {}, 'btn primary'), `Remplacer votre texte de « ${title} » par la nouvelle version`, () => { waiting.delete(s.id); o.set(withDraft(o.get(), { [s.id]: next.list }, next.facts, next.model, next.at)); draw(); }))));
    } else if (s.sentences.length) box.append(...s.sentences.map((x) => sentence(x, s.id, facts, box)));
    else box.append(el('p', { class: 'muted' }, HINT[s.id]));
    const out = removed.get(s.id) ?? [];
    if (out.length) box.append(el('details', { class: 'rule doc-out' }, el('summary', {}, el('span', {}, `Retiré du texte du modèle (${out.length})`)),
      ...out.map((x) => el('p', {}, el('s', {}, x.text), el('span', { class: 'muted' }, ` ${WHY[x.refused!]}${x.detail ? ` : « ${x.detail} »` : ''}.`)))));
    return box;
  }

  function draw(): void { keepFocus(main.contains(document.activeElement) ? main : side, paint); }
  function paint(): void {
    const c = o.get();
    const facts = factsNow();
    const seen = look(c, facts);
    drawSide(facts);
    note.remove();
    const open = seen.sections.flatMap((s) => s.sentences).filter((s) => s.open).length;
    const said = mention(c);
    const typed = el('input', { class: 'inp', id: 'doc-by', maxlength: 80, autocomplete: 'off', placeholder: 'Prénom', value: by, oninput: () => { by = typed.value; ok.disabled = !ready || !by.trim(); } });
    const ready = readyToAccept(seen.sections) && !waiting.size && !editing && !running;
    const ok = deliberate(el('button', { class: 'btn primary', type: 'button', disabled: !ready || !by.trim() }, 'J’ai relu, j’accepte ce texte'), 'Accepter la conclusion comme votre texte', () => {
      o.set({ ...o.get(), review: { by: by.trim(), at: new Date().toISOString() } });
      o.say('Texte accepté. Une mention discrète dit qu’une IA a aidé.');
      draw();
    });
    main.replaceChildren(...[
      said ? el('p', { class: c.review ? 'doc-mention' : 'doc-mention open' }, said) : null,
      seen.stale.length ? el('p', { class: 'missing' }, `${seen.stale.length} fait${seen.stale.length > 1 ? 's cités ont' : ' cité a'} changé dans Polis depuis la rédaction : relisez les phrases concernées.`) : null,
      ...seen.sections.map((s) => part(s, seen.facts)),
      said && !c.review ? el('div', { class: 'doc-accept' },
        el('p', {}, open ? `Il reste ${open} phrase${open > 1 ? 's' : ''} à relire : gardez, modifiez ou supprimez.` : waiting.size ? 'Choisissez d’abord entre les deux versions.' : 'Relisez tout, puis écrivez votre prénom. Le texte devient le vôtre : vous en répondez.'),
        el('div', { class: 'actions' }, el('label', { class: 'cm-field', for: 'doc-by' }, 'Relu par'), typed, ok)) : null,
      el('p', { class: 'doc-legal' }, `${DISCLAIMER} Les phrases sont comparées aux faits par un programme : il peut se tromper. Relisez.`),
    ].filter((x): x is HTMLElement => !!x));
  }

  return { side, main, draw, write: (only) => void write(only), close: () => { keepWords(); running?.abort(); } };
}

/** Takes one checked sentence out of the text the person has. The check tidies spaces and brackets: compared by letters. */
export function dropSentence(text: string, sentence: string): string {
  const letter = /[\p{L}\p{N}]/u;
  const wanted = sentence.replace(/[^\p{L}\p{N}]/gu, '');
  const pos: number[] = [];
  let all = '';
  for (let i = 0; i < text.length; i++) if (letter.test(text[i])) { all += text[i]; pos.push(i); }
  const at = wanted ? all.indexOf(wanted) : -1;
  if (at < 0) return text;
  let end = pos[at + wanted.length - 1] + 1;
  while (end < text.length && /[^\p{L}\p{N}«"([\n-]/u.test(text[end])) end++;
  return `${text.slice(0, pos[at])}${text.slice(end)}`.split('\n').filter((l) => letter.test(l)).join('\n').trim();
}
