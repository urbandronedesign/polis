/** The chapters of the guide: each a chunk of its own, fetched when the guide is opened. Served by the app, no internet. */

import { parse, type Chapter } from './markdown';

export type Lang = 'fr' | 'en';

const files = import.meta.glob<string>('./guide/*/*.md', { query: '?raw', import: 'default' });
const kept = new Map<Lang, Promise<Chapter[]>>();

export function loadGuide(lang: Lang): Promise<Chapter[]> {
  let all = kept.get(lang);
  if (!all) {
    const mine = Object.keys(files).filter((p) => p.startsWith(`./guide/${lang}/`)).sort();
    all = Promise.all(mine.map(async (p) => ({ file: p.slice(p.lastIndexOf('/') + 1, -3), ...parse(await files[p]()) })));
    kept.set(lang, all);
    all.catch(() => kept.delete(lang)); // another try at the next opening
  }
  return all;
}
