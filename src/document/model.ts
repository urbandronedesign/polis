/**
 * The « Dossier d'analyse » as one list of parts, before any page: the printed pages (`pages.ts`) and the Word file
 * (`docx.ts`) both read it, so they say the same. The content comes from the existing dossier (`report/dossier.ts`).
 * Pure, unit-tested.
 */

import type { ParcelDossier } from '../plu/fetch';
import { isRule } from '../chat/guard';
import { DISCLAIMER } from '../plu/rules';
import { rulesOf } from '../plu/typed';
import { buildDossier, type Block } from '../report/dossier';
import type { SiteData } from '../site/site';
import { blocks as cannotStay, look, mention, type Conclusion } from './draft';
import { buildFacts, KINDS, type Fact, type StudentWork } from './facts';
import type { Picture, Settings } from './saved';
import { PARTS, SECTIONS, type PartId } from './sections';
import { WHY } from './check';

export interface Cited { text: string; notes: number[]; withheld?: true }
export type DocBlock = Exclude<Block, { kind: 'figure' }>
  /** `alt`: said where the drawing cannot go. */
  | { kind: 'figure'; html: string }
  | { kind: 'heading'; text: string }
  | { kind: 'small'; text: string }
  | { kind: 'advice'; text: string }
  | { kind: 'mention'; text: string }
  | { kind: 'cited'; sentences: Cited[] }
  | { kind: 'numbered'; items: { n: number; text: string }[] }
  /** A sheet of its own, at true size. `svg` in millimetres. */
  | { kind: 'sheet'; title: string; svg: string; w: number; h: number; map: boolean }
  | { kind: 'picture'; title: string; caption: string; sha256: string };
export interface DocPart { id: PartId; title: string; /** Rules or zoning: the advice goes on each of its pages. */ plu: boolean; blocks: DocBlock[] }
export interface Source { what: string; from: string; date?: string; url?: string }
export interface DocModel {
  cover: Settings['cover'] | null;
  place: string;
  parcelId: string;
  day: string;
  parts: DocPart[];
  advice: string;
}

export interface DrawnMap { id: string; title: string; svg: string; w: number; h: number; source: string; plu: boolean }
export interface LostMap { id: string; title: string; why: string }
export interface DocInput {
  dossier: ParcelDossier;
  site: SiteData | null;
  settings: Settings;
  conclusion: Conclusion;
  pictures: Picture[];
  student: StudentWork;
  /** Every fact Polis holds now, with the student's: the numbers of the conclusion point at them. */
  facts?: Fact[];
  maps: (DrawnMap | LostMap)[];
  /** The proposals of « Études » (studies/report.ts). */
  studies?: { blocks: DocBlock[]; plu: boolean; credit: string } | null;
  now?: Date;
}

/** The dossier's own headings, by the part they go to. */
const OF: [RegExp, PartId][] = [
  [/^(?:Parcelle|À retenir)/, 'resume'], [/^Ensoleillement/, 'soleil'], [/^Topographie/, 'relief'], [/^Risques/, 'risques'], [/^Transport/, 'acces'],
  [/^Climat par saison/, 'climat'], [/^(?:Air|Climat \(modèle\))/, 'air'], [/^Vent/, 'vent'], [/^Zonage/, 'zonage'], [/^Règlement/, 'reglement'],
];
const MISSING_PART = 'Pas encore chargé au moment de l’export.';

/** Everything printed is listed with where it comes from. */
export function sourcesOf(i: DocInput, on: (id: PartId) => boolean): Source[] {
  const { dossier: d, site } = i;
  const today = `consulté le ${(i.now ?? new Date()).toLocaleDateString('fr-FR')}`;
  const LO = 'Licence Ouverte 2.0';
  const out: Source[] = [{ what: 'Parcelle et surface', from: `IGN, cadastre (API Carto), ${LO}`, date: today }];
  const all = on('resume');
  if ((all || on('relief')) && site?.topography) out.push({ what: 'Relief', from: `IGN${site.topography.source ? `, ${site.topography.source}` : ', altimétrie'}, ${LO}. Pente calculée par Polis`, date: today });
  if ((all || on('soleil')) && site) out.push({ what: 'Soleil', from: 'Calcul astronomique de Polis pour cette latitude, sans les masques' });
  if ((all || on('climat')) && site?.climate?.kind === 'measured') out.push({ what: 'Climat', from: `Météo-France, station ${site.climate.main.name}, mesures, ${LO}`, date: `${site.climate.from}-${site.climate.to}`, url: site.climate.main.url });
  if ((all || on('vent')) && site?.wind) out.push({ what: 'Vent', from: site.wind.source, date: site.wind.period, url: site.wind.url });
  if (on('air') && site?.environment) out.push({ what: 'Air', from: 'Open-Meteo, modèle à maille de plusieurs kilomètres, CC BY 4.0', date: today });
  if ((all || on('acces')) && site?.transport) out.push({ what: 'Transports', from: '© contributeurs d’OpenStreetMap, ODbL', date: today });
  if ((all || on('risques')) && site?.risks) out.push({ what: 'Risques', from: `Géorisques (GASPAR), à l’échelle de la commune, ${LO}`, date: today });
  if (all || on('zonage') || on('reglement')) out.push({ what: 'Document d’urbanisme', from: `Géoportail de l’urbanisme (GPU), ${d.tierA.documentType}`, date: d.tierA.approvalDate ? `approuvé le ${d.tierA.approvalDate.split('-').reverse().join('/')}` : today, url: d.tierA.citation.url });
  if (on('reglement')) {
    const seen = new Set<string>();
    for (const r of rulesOf(d)) if (r.confirmed && r.citation?.url && !seen.has(r.citation.url) && r.citation.url !== d.tierA.citation.url) { seen.add(r.citation.url); out.push({ what: 'Règlement', from: r.citation.documentTitle ?? 'Document officiel', url: r.citation.url }); }
  }
  if (on('cartes')) for (const m of i.maps) if ('svg' in m) out.push({ what: `Carte « ${m.title} »`, from: m.source, date: today });
  if (on('vues')) for (const p of i.pictures) out.push({ what: p.title || p.file.name, from: [p.file.source || 'source non précisée', p.file.author, p.file.licence].filter(Boolean).join(', '), ...(p.file.date ? { date: p.file.date } : {}) });
  if (on('etudes') && i.studies) out.push({ what: 'Études formelles', from: `Dessins et textes des étudiants. Mesures et images : Polis${i.studies.credit ? `, d’après ${i.studies.credit}` : ''}`, date: today });
  if ((on('releve') && i.student.notes.length) || (on('fiche') && i.student.sheet)) out.push({ what: 'Relevé et synthèse', from: 'Observations de l’étudiant' });
  return out;
}

function conclusionBlocks(c: Conclusion, now: Fact[]): { blocks: DocBlock[]; plu: boolean } {
  const { sections, facts, stale } = look(c, now);
  const order: number[] = [];
  const noteOf = (n: number) => { if (!order.includes(n)) order.push(n); return order.indexOf(n) + 1; };
  const out: DocBlock[] = [];
  let plu = false;
  const said = mention(c);
  for (const s of sections) {
    if (!s.sentences.length) continue;
    out.push({ kind: 'heading', text: SECTIONS.find((x) => x.id === s.id)!.title });
    const proofs = new Map<string, Fact>();
    out.push({ kind: 'cited', sentences: s.sentences.map((x): Cited => {
      if (cannotStay(x)) { plu = true; return { text: `[Phrase non imprimée : ${WHY[x.refused!]}.]`, notes: [], withheld: true }; }
      const known = x.cites.filter((n) => facts.some((f) => f.n === n));
      for (const n of known) { const f = facts.find((g) => g.n === n)!; if (f.rule) proofs.set(f.id, f); if (f.rule || f.id === 'zone' || f.id === 'protections') plu = true; }
      return { text: x.text.replace(/\s*\[[\d, ]+\](?=\s*[.?]?$)/, ''), notes: known.map(noteOf) };
    }) });
    // The official words go with the sentence that uses them.
    for (const f of proofs.values()) out.push({ kind: 'quote', text: f.rule!.quote, cite: [`art. ${f.rule!.article}`, f.rule!.page && `p. ${f.rule!.page}`, f.rule!.mark, f.rule!.url].filter(Boolean).join(' · ') });
  }
  if (order.length) {
    out.push({ kind: 'heading', text: 'Faits cités' });
    out.push({ kind: 'numbered', items: order.map((n, k) => {
      const f = facts.find((x) => x.n === n)!;
      const old = stale.includes(f) ? ' Valeur au moment de la rédaction : Polis donne autre chose aujourd’hui.' : '';
      return { n: k + 1, text: `${f.rule ? `${f.rule.label} : ${f.rule.value}` : f.text.replace(/\.$/, '')}. ${KINDS[f.kind][0].toUpperCase()}${KINDS[f.kind].slice(1)}. ${f.source}${f.date ? `, ${f.date}` : ''}.${old}` };
    }) });
  }
  if (said) out[c.review ? 'push' : 'unshift']({ kind: 'mention', text: said });
  return { blocks: out, plu };
}

export function buildDocument(i: DocInput): DocModel {
  const { dossier: d, site, settings, student } = i;
  const now = i.now ?? new Date();
  const base = buildDossier(d, site, now, null);
  const on = (id: PartId) => settings.parts.some((p) => p.id === id && p.on);
  const facts = i.facts ?? buildFacts({ dossier: d, site, student, now });

  const content = (id: PartId): { blocks: DocBlock[]; plu?: boolean } => {
    switch (id) {
      case 'cartes': {
        const lost = i.maps.filter((m): m is LostMap => !('svg' in m));
        const drawn = i.maps.filter((m): m is DrawnMap => 'svg' in m);
        return { blocks: [
          ...(lost.length ? [{ kind: 'text', text: 'Cartes demandées, non dessinées :' }, { kind: 'list', items: lost.map((m) => `${m.title} : ${m.why}`) }] as DocBlock[] : []),
          ...drawn.map((m): DocBlock => ({ kind: 'sheet', title: m.title, svg: m.svg, w: m.w, h: m.h, map: true })),
        ] };
      }
      case 'vues': return { blocks: i.pictures.map((p): DocBlock => ({ kind: 'picture', title: p.title || p.file.name, caption: [p.caption, p.file.source && `Source : ${p.file.source}`].filter(Boolean).join(' '), sha256: p.file.sha256 })) };
      case 'releve': return { plu: student.notes.some((n) => isRule(n.text)), blocks: student.notes.length ? [
        { kind: 'small', text: 'Observations de l’étudiant. Ce ne sont pas des données de Polis, ni des règles.' },
        { kind: 'list', items: student.notes.map((n) => `${n.place ? `${n.place} : ` : ''}${n.text}${n.date ? ` (${n.date.split('-').reverse().join('/')}${n.measured ? ', mesuré sur place' : ''})` : ''}`) },
      ] : [] };
      case 'fiche': return { blocks: student.sheet ? [{ kind: 'sheet', title: student.sheet.title, svg: student.sheet.svg, ...sizeOf(student.sheet.svg), map: false }] : [] };
      case 'conclusion': return conclusionBlocks(i.conclusion, facts);
      case 'etudes': return i.studies ?? { blocks: [] };
      case 'sources': return { blocks: [{ kind: 'list', items: sourcesOf(i, on).map((s) => `${s.what} : ${s.from}${s.date ? `, ${s.date}` : ''}.${s.url ? ` ${s.url}` : ''}`) }] };
      default: {
        const mine = base.sections.filter((s) => OF.find(([re]) => re.test(s.heading))?.[1] === id);
        // Each heading of the dossier says how its data were made: that stays, under the title.
        const how = mine.flatMap((s) => /\(([^)]*(?:calculé|IGN|Géorisques|OSM|mesuré|modèle|Open-Meteo)[^)]*)\)/.exec(s.heading)?.[1] ?? []);
        const blocks: DocBlock[] = mine.flatMap((s) => s.blocks);
        if (!blocks.length) return { blocks: !site && !['zonage', 'reglement'].includes(id) ? [{ kind: 'text', text: MISSING_PART }] : [] };
        return { blocks: [...(how.length ? [{ kind: 'small', text: `${how.join(' ; ').replace(/^./, (c) => c.toUpperCase())}.` } as DocBlock] : []), ...blocks], plu: id === 'zonage' || id === 'reglement' || id === 'resume' };
      }
    }
  };

  const parts: DocPart[] = settings.parts.filter((p) => p.on).flatMap(({ id }) => {
    const { blocks, plu = false } = content(id);
    return blocks.length ? [{ id, title: PARTS.find((p) => p.id === id)!.title, plu, blocks }] : [];
  });
  return {
    cover: settings.cover.on ? settings.cover : null,
    place: d.parcel.commune ?? `Commune ${d.parcel.codeInsee}`, parcelId: d.parcel.id, day: now.toLocaleDateString('fr-FR'),
    parts, advice: DISCLAIMER,
  };
}

/** Size written on an SVG sheet, in millimetres. */
export function sizeOf(svg: string): { w: number; h: number } {
  const [w, h] = ['width', 'height'].map((k) => Number(new RegExp(`<svg[^>]*\\s${k}="([\\d.]+)mm"`).exec(svg)?.[1]));
  return w > 0 && h > 0 ? { w, h } : { w: 210, h: 297 };
}

/** Every colour of a drawing as a grey of the same lightness: real greys, so that lines stay lines on paper. */
export const greyed = (svg: string): string => svg.replace(/#([0-9a-f]{6}|[0-9a-f]{3})\b(?=["';\s)}!,])/gi, (_, hex: string) => {
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((k) => parseInt(full.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const v = Math.round(255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
  return `#${v}${v}${v}`;
});
