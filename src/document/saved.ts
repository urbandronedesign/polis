/**
 * What the project keeps of the document: its settings, the conclusion and which pictures it shows. It may come from
 * anyone's file, so only known fields are read, each checked. No page needed: the server reads projects too.
 *
 * Names, course and logo are here because the person typed them for the cover. They are never sent to a model.
 */

import { isHash, isObj, line, readAsset, type Asset } from '../library/asset';
import type { Part } from '../project/parts';
import type { Conclusion, DraftOptions } from './draft';
import type { Fact } from './facts';
import { ACCENTS, KINDS, PARTS, SECTIONS, SIZES, STYLES, type Accent, type FactKind, type PartId, type SectionId, type SizeId, type StyleId } from './sections';

export interface ChosenMap { id: string; scale: number }
/** A picture kept beside the project (`putFile`), with what must be said under it. */
export interface Picture { file: Asset; title: string; caption: string }
export interface Settings {
  format: 'A4' | 'A3';
  style: StyleId;
  accent: Accent;
  size: SizeId;
  /** Prints in greys. */
  grey: boolean;
  pageNumbers: boolean;
  cover: { on: boolean; title: string; names: string; course: string; date: string; /** PNG or JPEG, as a data address. */ logo: string };
  parts: { id: PartId; on: boolean }[];
  maps: ChosenMap[];
}
export interface SavedDocument { settings: Settings; conclusion: Conclusion; pictures: Picture[] }

export const MAX_MAPS = 12;
export const MAX_PICTURES = 12;
export const MAX_LOGO = 160_000;
export const SCALES = [1000, 2000, 5000, 10000];
const MAX_TEXT = 6000;

export const DEFAULT_OPTIONS: DraftOptions = { length: 'courte', tone: 'simple', notes: true };
export const blankConclusion = (): Conclusion => ({ sections: SECTIONS.map(({ id }) => ({ id, text: '', ai: false })), facts: [], seen: [], ai: null, review: null, options: { ...DEFAULT_OPTIONS } });
export const blankSettings = (): Settings => ({
  format: 'A4', style: 'atelier', accent: ACCENTS[0].id, size: 'normal', grey: false, pageNumbers: true,
  cover: { on: true, title: 'Analyse de site', names: '', course: '', date: '', logo: '' },
  parts: PARTS.map(({ id }) => ({ id, on: true })), maps: [],
});
export const blankDocument = (): SavedDocument => ({ settings: blankSettings(), conclusion: blankConclusion(), pictures: [] });

const one = <T extends string>(v: unknown, all: readonly { id: T }[], or: T): T => all.find((x) => x.id === v)?.id ?? or;
/** Several lines, without the characters that hide or turn a text round. */
const words = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max * 2).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').slice(0, max).replace(/\p{Cs}/gu, '') : '');
const link = (v: unknown): string => (typeof v === 'string' && v.length < 600 && /^https?:\/\/[^\s"'<>]+$/i.test(v) ? v : '');
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

export function readSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  const c = isObj(s.cover) ? s.cover : {};
  const base = blankSettings();
  const parts = new Map<PartId, boolean>();
  for (const p of list(s.parts, 60)) if (isObj(p)) { const known = PARTS.find((x) => x.id === p.id); if (known && !parts.has(known.id)) parts.set(known.id, p.on !== false); }
  // A part added to Polis since: where it stands by default, and shown.
  const order = [...parts].map(([id, on]) => ({ id, on }));
  base.parts.forEach((p, i) => { if (!parts.has(p.id)) order.splice(Math.min(i, order.length), 0, p); });
  const maps = new Map<string, ChosenMap>();
  for (const m of list(s.maps, 60)) if (isObj(m) && typeof m.id === 'string' && /^[a-z0-9-]{1,40}$/.test(m.id) && maps.size < MAX_MAPS) maps.set(m.id, { id: m.id, scale: SCALES.includes(m.scale as number) ? (m.scale as number) : 2000 });
  return {
    format: s.format === 'A3' ? 'A3' : 'A4', style: one(s.style, STYLES, base.style), accent: one(s.accent, ACCENTS, base.accent), size: one(s.size, SIZES, base.size), grey: s.grey === true, pageNumbers: s.pageNumbers !== false,
    cover: {
      on: c.on !== false, title: typeof c.title === 'string' ? line(c.title, 120) : base.cover.title, names: line(c.names, 200), course: line(c.course, 160), date: line(c.date, 40),
      logo: typeof c.logo === 'string' && c.logo.length <= MAX_LOGO && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(c.logo) ? c.logo : '',
    },
    parts: order, maps: [...maps.values()],
  };
}

function readFact(v: unknown): Fact | null {
  if (!isObj(v) || !Number.isInteger(v.n) || (v.n as number) < 1 || (v.n as number) > 999 || !Object.hasOwn(KINDS, String(v.kind))) return null;
  // The proof of a rule is never read from a file: only one retained here counts (draft.ts, `look`).
  const f: Fact = { n: v.n as number, id: line(v.id, 160), kind: v.kind as FactKind, label: line(v.label, 160), text: line(v.text, 1500), source: line(v.source, 300), about: '' };
  // Compared with the words of a sentence as a pattern: only letters, figures, spaces and bars, so that no pattern can stall the page.
  f.about = typeof v.about === 'string' && /^[a-z0-9 |]{1,1500}$/.test(v.about) ? v.about.split('|').filter((x) => x.trim()).join('|') : '';
  if (!f.id || !f.text || !f.source) return null;
  if (!f.about) f.about = '$^';
  const [date, url] = [line(v.date, 60), link(v.url)];
  return { ...f, ...(date ? { date } : {}), ...(url ? { url } : {}), ...(v.commune === true ? { commune: true as const } : {}) };
}

export function readConclusion(v: unknown): Conclusion {
  const out = blankConclusion();
  if (!isObj(v)) return out;
  const given = list(v.sections, 20).filter(isObj);
  out.sections = out.sections.map((s) => { const g = given.find((x) => x.id === s.id); return g ? { id: s.id as SectionId, text: words(g.text, MAX_TEXT), ai: g.ai === true } : s; });
  const numbers = new Set<number>();
  for (const x of list(v.facts, 200)) { const f = readFact(x); if (f && !numbers.has(f.n)) { numbers.add(f.n); out.facts.push(f); } }
  out.seen = list(v.seen, 80).flatMap((x) => (typeof x === 'string' ? [words(x, 800)] : []));
  const ai = isObj(v.ai) ? { model: line(v.ai.model, 80), at: line(v.ai.at, 30) } : null;
  // A text whose origin was taken out of the file still says that a model wrote it.
  out.ai = ai?.model ? ai : out.sections.some((s) => s.ai) ? { model: 'modèle non précisé', at: '' } : null;
  const review = isObj(v.review) ? { by: line(v.review.by, 80), at: line(v.review.at, 30) } : null;
  out.review = review?.by ? review : null;
  const o = isObj(v.options) ? v.options : {};
  out.options = { length: o.length === 'page' ? 'page' : 'courte', tone: o.tone === 'professionnel' ? 'professionnel' : 'simple', notes: o.notes !== false };
  return out;
}

export function readDocument(v: unknown): SavedDocument | null {
  if (!isObj(v)) return null;
  const pictures = new Map<string, Picture>();
  for (const p of list(v.pictures, 40)) {
    const file = isObj(p) ? readAsset(p.file) : null;
    if (file?.kind === 'image' && isHash(file.sha256) && pictures.size < MAX_PICTURES) pictures.set(file.sha256, { file, title: line((p as { title?: unknown }).title, 120), caption: line((p as { caption?: unknown }).caption, 300) });
  }
  return { settings: readSettings(v.settings), conclusion: readConclusion(v.conclusion), pictures: [...pictures.values()] };
}

/** The entry for `PARTS` of src/project/parts.ts. */
export const documentPart: Part<SavedDocument> = {
  name: 'document', label: 'le dossier d’analyse', version: 1, maxText: 420_000, slot: (id) => `polis.document.${id}`,
  read: readDocument, files: (d) => d.pictures.map((p) => p.file),
};
