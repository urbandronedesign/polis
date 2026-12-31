/** The guide (design/pages/guide.md): contents and search on the left, one chapter on the right. F1 and « Aide ». */

import '../styles/guide.css';
import { el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { loadGuide, type Lang } from './load';
import { domId, plainText, render, search, type Chapter, type Hit } from './markdown';

const KEY = 'polis.guide.lang';
const CHAPTER_OF: Record<string, string> = { site: '02-site', rules: '03-rules', brief: '06-brief', studies: '07-volume', volume: '07-volume' };
/** The chapter that goes with a step of the app. */
export const chapterFor = (step: string): string => CHAPTER_OF[step] ?? '01-start';

const WORDS = {
  fr: { search: 'Chercher dans le guide', contents: 'Sommaire', none: 'Aucun résultat.', missing: 'Le guide n’est pas disponible.' },
  en: { search: 'Search the guide', contents: 'Contents', none: 'No result.', missing: 'The guide is not available.' },
};

function remembered(): Lang {
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'fr'; } catch { return 'fr'; }
}

function build() {
  let lang = remembered();
  let chapters: Chapter[] = [];
  let file = '';
  let asked = 0;

  const dialog = el('dialog', { class: 'guide', 'aria-labelledby': 'guide-title' });
  const input = el('input', { class: 'inp gd-search', type: 'search', autocomplete: 'off' });
  const nav = el('nav', { class: 'gd-nav' });
  const text = el('article', { class: 'gd-text' });
  const main = el('div', { class: 'gd-main', tabindex: '0' }, text);
  const langs = (['fr', 'en'] as const).map((l) => el('button', { type: 'button', lang: l, onclick: () => void speak(l) }, l === 'fr' ? 'Français' : 'English'));
  dialog.append(
    pageHead('guide-title', 'Guide', () => dialog.close(), input, el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Langue / Language' }, ...langs)),
    el('div', { class: 'gd-body' }, nav, main),
  );

  const heading = (id: string) => text.querySelector<HTMLElement>(`#${domId(id)}`);

  /** Shows a chapter, at its top or at a section of it. */
  function show(to: string, id?: string | null): void {
    const c = chapters.find((x) => x.file === to) ?? chapters[0];
    if (!c) return;
    if (c.file !== file) {
      file = c.file;
      text.replaceChildren(el('h1', { tabindex: '-1' }, c.title), ...render(c.blocks));
      list();
    }
    const at = id ? heading(id) : null;
    main.scrollTop = at ? main.scrollTop + at.getBoundingClientRect().top - main.getBoundingClientRect().top - 8 : 0;
    at?.focus({ preventScroll: true });
  }

  /** The section, in whatever chapter. */
  function go(id: string): void {
    const c = chapters.find((x) => x.blocks.some((b) => 'id' in b && b.id === id));
    if (c) show(c.file, id);
  }

  /** The left column: what the search found, else the contents, with the sections of the chapter shown. */
  function list(): void {
    const query = input.value.trim();
    nav.setAttribute('aria-label', WORDS[lang].contents);
    if (query) {
      const hits = search(chapters, query);
      nav.replaceChildren(el('p', { class: 'gd-count', role: 'status' }, hits.length ? `${hits.length}` : WORDS[lang].none), ...hits.map(result));
      return;
    }
    nav.replaceChildren(el('ul', {}, ...chapters.map((c) => el('li', {},
      el('button', { type: 'button', 'aria-current': c.file === file ? 'page' : undefined, onclick: () => show(c.file) }, c.title),
      c.file === file && sections(c),
    ))));
  }
  const sections = (c: Chapter) => el('ul', {}, ...c.blocks.flatMap((b) => (b.kind === 'h2'
    ? [el('li', {}, el('button', { type: 'button', onclick: () => go(b.id) }, plainText(b.text)))] : [])));

  const result = (h: Hit) => el('button', { type: 'button', class: 'gd-hit', onclick: () => show(h.file, h.id) },
    el('strong', {}, h.title),
    h.title !== h.chapter && el('span', { class: 'gd-of' }, h.chapter),
    el('span', {}, h.extract[0], el('mark', {}, h.extract[1]), h.extract[2]));

  /** The last section whose title has passed the top: where the other language opens. */
  function reading(): string | null {
    const top = main.getBoundingClientRect().top + 48;
    return [...text.querySelectorAll<HTMLElement>('[data-id]')].filter((h) => h.getBoundingClientRect().top <= top).at(-1)?.dataset.id ?? null;
  }

  async function speak(to: Lang, chapter = file): Promise<void> {
    const id = chapter === file ? reading() : null;
    const mine = ++asked;
    lang = to;
    try { localStorage.setItem(KEY, to); } catch { /* not remembered */ }
    langs.forEach((b) => { b.classList.toggle('on', b.lang === to); b.setAttribute('aria-pressed', String(b.lang === to)); });
    input.placeholder = WORDS[to].search;
    input.setAttribute('aria-label', WORDS[to].search);
    text.lang = nav.lang = to;
    const got = await loadGuide(to).catch(() => [] as Chapter[]);
    if (mine !== asked) return; // another language or chapter was asked meanwhile
    chapters = got;
    file = '';
    if (got.length) show(chapter, id);
    else {
      text.replaceChildren(el('p', {}, WORDS[to].missing));
      nav.replaceChildren();
    }
  }

  input.addEventListener('input', list);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !input.value) return;
    e.preventDefault(); // the first Escape empties the search, the next closes the guide
    input.value = '';
    list();
  });
  dialog.addEventListener('click', (e) => {
    const link = (e.target as Element).closest('a[href^="#"]');
    if (!link) return;
    e.preventDefault();
    go(link.getAttribute('href')!.slice(1));
  });

  return {
    dialog,
    open(chapter: string): void {
      openPage(dialog);
      void speak(lang, chapter);
    },
  };
}

let guide: ReturnType<typeof build> | null = null;

export function openGuide(chapter: string): void {
  (guide ??= build()).open(chapter);
}

/** F1: opens at the chapter of the step, or closes the guide that is open. */
export function toggleGuide(step: string): void {
  if (guide?.dialog.open) guide.dialog.close();
  else openGuide(chapterFor(step));
}
