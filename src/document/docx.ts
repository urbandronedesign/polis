/**
 * The same document as a Word file, made of real styles: changing « Titre 1 » in Word changes every title. Its pages are
 * Word's own. Pure: the pictures are given already drawn (`word.ts`). Fonts are ones Word has, never embedded.
 */

import { greyed, type DocBlock, type DocModel } from './model';
import type { Settings } from './saved';
import { SIZES, type StyleId } from './sections';
import { PAGE } from './paper';
import { glue } from '../context/sheet';
import { zip } from './zip';

export interface Drawn { bytes: Uint8Array; type: 'png' | 'jpeg'; /** Millimetres on paper. */ w: number; h: number; /** 1:scale, for an outline drawn true. */ scale?: number }
/** Pictures by the block they stand for. */
export type Images = Map<DocBlock | 'logo' | 'outline', Drawn>;

const xml = (s: string): string => s.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const twip = (mm: number) => Math.round((mm / 25.4) * 1440);
const emu = (mm: number) => Math.round(mm * 36000);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

interface Look { body: string; title: string; h1: number; h1b: boolean; h2i: boolean; cover: number; coverB: boolean; rule: boolean; colour: 1 | 2 }
/** Sizes in points. `colour`: which titles take the accent. */
const LOOK: Record<StyleId, Look> = {
  atelier: { body: 'Calibri', title: 'Calibri', h1: 17, h1b: true, h2i: false, cover: 36, coverB: true, rule: true, colour: 2 },
  revue: { body: 'Georgia', title: 'Georgia', h1: 24, h1b: false, h2i: true, cover: 42, coverB: false, rule: false, colour: 1 },
  affiche: { body: 'Arial', title: 'Arial', h1: 30, h1b: true, h2i: false, cover: 54, coverB: true, rule: false, colour: 2 },
};

function stylesXml(s: Settings, accent: string): string {
  const l = LOOK[s.style];
  const pt = SIZES.find((x) => x.id === s.size)!.pt;
  const half = (p: number) => `<w:sz w:val="${Math.round(p * 2)}"/><w:szCs w:val="${Math.round(p * 2)}"/>`;
  const font = (f: string) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`;
  const col = (c: string) => `<w:color w:val="${c}"/>`;
  const para = (id: string, name: string, ppr: string, rpr: string, more = '') => `<w:style w:type="paragraph" ${more.includes('custom') ? 'w:customStyle="1" ' : ''}w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${more.includes('next') ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const gap = (a: number, b: number) => `<w:spacing w:before="${a * 20}" w:after="${b * 20}"/>`;
  const SOFT = '55503F';
  return `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${font(l.body)}${col('1C1B16')}${half(pt)}<w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${Math.round(pt * 11)}" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="character" w:default="1" w:styleId="Policepardfaut"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableauNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
${para('Titre', 'Title', `<w:keepNext/>${gap(60, 12)}<w:contextualSpacing/>`, `${font(l.title)}${l.coverB ? '<w:b/>' : ''}${l.colour === 1 || s.style === 'affiche' ? col(accent) : ''}${half(l.cover)}`, 'next')}
${para('Sous-titre', 'Subtitle', gap(0, 2), half(14), 'next')}
${para('Titre1', 'heading 1', `<w:keepNext/><w:keepLines/>${l.rule ? '<w:pBdr><w:top w:val="single" w:sz="12" w:space="6" w:color="1C1B16"/></w:pBdr>' : ''}${gap(24, 8)}<w:outlineLvl w:val="0"/>`, `${font(l.title)}${l.h1b ? '<w:b/>' : ''}${l.colour === 1 ? col(accent) : ''}${half(l.h1)}`, 'next')}
${para('Titre2', 'heading 2', `<w:keepNext/><w:keepLines/>${gap(12, 4)}<w:outlineLvl w:val="1"/>`, `${font(l.title)}${l.h2i ? '<w:i/>' : '<w:b/>'}${l.colour === 2 ? col(accent) : ''}${half(pt * 1.12)}`, 'next')}
${para('Citation', 'Quote', `<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="${accent}"/></w:pBdr>${gap(4, 8)}<w:ind w:left="284"/>`, '<w:i/>')}
${para('Lgende', 'caption', `${gap(2, 10)}`, half(pt * 0.85))}
${para('Listepuces', 'List Bullet', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>${gap(0, 3)}<w:contextualSpacing/>`, '')}
${para('TM1', 'toc 1', '<w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/>', '')}
${para('En-tte', 'header', gap(0, 0), `${col(SOFT)}${half(8)}`)}
${para('Pieddepage', 'footer', gap(0, 0), `${col(SOFT)}${half(8)}`)}
${para('PolisSource', 'Polis Source', gap(0, 6), `${col(SOFT)}${half(pt * 0.8)}`, 'custom')}
${para('PolisFait', 'Polis Fait cité', `${gap(0, 3)}<w:ind w:left="454" w:hanging="454"/>`, half(pt * 0.85), 'custom')}
${para('PolisAvertissement', 'Polis Avertissement', gap(4, 6), `<w:b/>${half(pt * 0.85)}`, 'custom')}
${para('PolisMentionIA', 'Polis Mention IA', gap(4, 6), `${col(SOFT)}${half(pt * 0.85)}`, 'custom')}
<w:style w:type="table" w:customStyle="1" w:styleId="PolisTableau"><w:name w:val="Polis Tableau"/><w:basedOn w:val="TableauNormal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CFC9BA"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CFC9BA"/></w:tblBorders><w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblStylePr w:type="firstRow"><w:rPr><w:b/></w:rPr><w:tcPr><w:tcBorders><w:bottom w:val="single" w:sz="12" w:space="0" w:color="1C1B16"/></w:tcBorders></w:tcPr></w:tblStylePr></w:style>
<w:style w:type="character" w:customStyle="1" w:styleId="PolisAppel"><w:name w:val="Polis Appel de fait"/><w:rPr><w:b/>${col(accent)}<w:vertAlign w:val="superscript"/></w:rPr></w:style>
</w:styles>`;
}

const run = (t: string, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(glue(t))}</w:t></w:r>`;
const p = (style: string, inner: string, ppr = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${ppr}</w:pPr>${inner}</w:p>`;
const field = (code: string, now: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${now}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;

/** The Word file. A picture that is missing from `images` is said in its place. */
export function docx(m: DocModel, s: Settings, images: Images): Uint8Array<ArrayBuffer> {
  const accent = (s.grey ? greyed(`"${s.accent}"`).slice(1, 8) : s.accent).slice(1).toUpperCase();
  const page = PAGE[s.format];
  const text = { w: (page.w - 40 - (page.cols - 1) * 13) / page.cols };
  const media: { name: string; data: Uint8Array }[] = [];
  const rels: string[] = [];
  const rel = (type: string, target: string) => { const id = `rId${rels.length + 1}`; rels.push(`<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`); return id; };
  let drawn = 0;
  const graphic = (d: Drawn, w: number, h: number, alt: string) => {
    const name = `image${media.length + 1}.${d.type}`;
    media.push({ name: `word/media/${name}`, data: d.bytes });
    const id = rel('image', `media/${name}`);
    const n = ++drawn;
    return {
      doc: `<wp:docPr id="${n}" name="Image ${n}" descr="${xml(alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>`,
      body: `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`,
    };
  };
  const inline = (d: Drawn, alt: string, maxW = text.w, maxH = 200) => {
    const k = Math.min(1, maxW / d.w, maxH / d.h);
    const g = graphic(d, d.w * k, d.h * k, alt);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(d.w * k)}" cy="${emu(d.h * k)}"/>${g.doc}${g.body}</wp:inline></w:drawing></w:r>`;
  };
  /** A sheet at its true size, against the corner of the page. */
  const fullPage = (d: Drawn, alt: string) => {
    const g = graphic(d, d.w, d.h, alt);
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${emu(d.w)}" cy="${emu(d.h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>${g.doc}${g.body}</wp:anchor></w:drawing></w:r>`;
  };

  const plu = m.parts.some((x) => x.plu);
  const ref = { head: rel('header', 'header1.xml'), foot: rel('footer', 'footer1.xml'), sheet: rel('footer', 'footer2.xml'), none: rel('footer', 'footer3.xml'), blank: rel('header', 'header2.xml') };
  rel('styles', 'styles.xml');
  rel('numbering', 'numbering.xml');
  rel('settings', 'settings.xml');
  const sect = (kind: 'cover' | 'text' | 'sheet', w: number, h: number) => {
    const side = kind === 'sheet' ? 10 : 20;
    const [hr, fr] = kind === 'text' ? [ref.head, ref.foot] : [ref.blank, kind === 'sheet' ? ref.sheet : ref.none];
    return `<w:sectPr><w:headerReference w:type="default" r:id="${hr}"/><w:footerReference w:type="default" r:id="${fr}"/><w:type w:val="nextPage"/><w:pgSz w:w="${twip(w)}" w:h="${twip(h)}"${w > h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${twip(kind === 'sheet' ? 10 : 20)}" w:right="${twip(side)}" w:bottom="${twip(kind === 'sheet' ? 10 : 23)}" w:left="${twip(side)}" w:header="${twip(9)}" w:footer="${twip(kind === 'sheet' ? 3 : 9)}" w:gutter="0"/><w:cols w:num="${kind === 'text' ? page.cols : 1}" w:space="${twip(13)}"/></w:sectPr>`;
  };
  /** Closes a section: its last paragraph carries its page. */
  const close = (props: string, inner = '') => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${props}</w:pPr>${inner}</w:p>`;

  const cell = (w: number, inner: string) => `<w:tc><w:tcPr><w:tcW w:w="${twip(w)}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const table = (widths: number[], rows: string, first: boolean) => `<w:tbl><w:tblPr><w:tblStyle w:val="PolisTableau"/><w:tblW w:w="${twip(widths.reduce((a, b) => a + b, 0))}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="${first ? '0020' : '0000'}" w:firstRow="${first ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${twip(w)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>${p('', '', '<w:spacing w:before="0" w:after="60" w:line="120" w:lineRule="exact"/>')}`;
  const TIGHT = '<w:spacing w:before="40" w:after="40" w:line="252" w:lineRule="auto"/>';

  function body(blocks: DocBlock[]): string {
    const out: string[] = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      switch (b.kind) {
        case 'kv': {
          const rows: string[] = [];
          for (; blocks[i]?.kind === 'kv'; i++) {
            const k = blocks[i] as Extract<DocBlock, { kind: 'kv' }>;
            rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(text.w * 0.32, p('', run(k.label), TIGHT))}${cell(text.w * 0.68, p('', run(k.value, '<w:b/>'), TIGHT) + (k.source ? p('PolisSource', run(k.source), '<w:spacing w:before="0" w:after="40"/>') : ''))}</w:tr>`);
          }
          i--;
          out.push(table([text.w * 0.32, text.w * 0.68], rows.join(''), false));
          break;
        }
        case 'text': out.push(p('', run(b.text))); break;
        case 'heading': out.push(p('Titre2', run(b.text))); break;
        case 'small': out.push(p('PolisSource', run(b.text), i ? '' : '<w:keepNext/>')); break;
        case 'advice': out.push(p('PolisAvertissement', run(b.text))); break;
        case 'mention': out.push(p('PolisMentionIA', run(b.text, /^Brouillon/.test(b.text) ? '<w:b/><w:color w:val="1C1B16"/><w:sz w:val="22"/><w:szCs w:val="22"/>' : ''))); break;
        case 'list': out.push(...b.items.map((x) => p('Listepuces', run(x)))); break;
        case 'numbered': out.push(...b.items.map((x) => p('PolisFait', `${run(String(x.n), '<w:b/>')}<w:r><w:tab/></w:r>${run(x.text)}`))); break;
        case 'quote': out.push(p('Citation', run(`« ${b.text} »`)), ...(b.cite ? [p('PolisSource', run(b.cite), '<w:ind w:left="284"/>')] : [])); break;
        case 'cited': out.push(p('', b.sentences.map((x) => run(x.text, x.withheld ? '<w:i/>' : '') + (x.notes.length ? run(x.notes.join(', '), '<w:rStyle w:val="PolisAppel"/>') : '') + run(' ')).join(''))); break;
        case 'table': {
          const n = b.head.length;
          const first = n > 6 ? text.w * 0.2 : text.w / n;
          const widths = [first, ...Array.from({ length: n - 1 }, () => (text.w - first) / (n - 1))];
          const size = n > 6 ? '<w:sz w:val="13"/><w:szCs w:val="13"/>' : '';
          const row = (r: string[], head: boolean) => `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${r.map((x, k) => cell(widths[k] ?? widths[1], p('', run(x, (head ? '<w:b/>' : '') + size), `${TIGHT}${k ? '<w:jc w:val="right"/>' : ''}`))).join('')}</w:tr>`;
          out.push(table(widths, row(b.head, true) + b.rows.map((r) => row(r, false)).join(''), true));
          break;
        }
        case 'figure': {
          const d = images.get(b);
          out.push(d ? p('', inline(d, b.html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, c: string) => String.fromCharCode(Number(c))).replace(/\s+/g, ' ').trim().slice(0, 400))) : p('PolisSource', run('Graphique non dessiné dans ce fichier Word : voir le PDF.')));
          break;
        }
        case 'picture': {
          const d = images.get(b);
          out.push(d ? p('', inline(d, b.title), '<w:keepNext/>') : p('PolisSource', run('Image absente de cet ordinateur : ajoutez-la de nouveau.')), p('Lgende', run(b.title, '<w:b/>') + run(` ${b.caption}`)));
          break;
        }
        case 'sheet': break; // a page of its own, below
      }
    }
    return out.join('');
  }

  const sections: string[] = [];
  let bookmark = 0;
  const listed = m.parts.filter((x) => x.blocks.length);
  const title = (part: (typeof listed)[number]) => { bookmark++; return p('Titre1', `<w:bookmarkStart w:id="${bookmark}" w:name="_Toc${bookmark}"/>${run(part.title)}<w:bookmarkEnd w:id="${bookmark}"/>`); };
  if (m.cover) {
    const c = m.cover;
    const [logo, outline] = [images.get('logo'), images.get('outline')];
    const toc = listed.map((x, i) => `<w:hyperlink w:anchor="_Toc${i + 1}">${run(x.title)}</w:hyperlink>`);
    // Without page numbers: Word would only count them once the person asks, and an old number is wrong.
    const code = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\n \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>';
    sections.push([
      logo ? p('', inline(logo, 'Logo de l’école', 55, 24), '<w:jc w:val="right"/>') : '',
      p('Titre', run(c.title || 'Dossier d’analyse')), p('Sous-titre', run(m.place)), p('PolisSource', run(`Parcelle ${m.parcelId}`)),
      outline ? p('', inline(outline, 'Contour de la parcelle', text.w, 95), '<w:spacing w:before="360" w:after="60"/>') + p('PolisSource', run(`Contour de la parcelle au cadastre, ${outline.scale ? `1:${outline.scale}, ` : ''}nord en haut`)) : '',
      ...[c.names, c.course, c.date].filter(Boolean).map((x, i) => p('', run(x, i || !c.names ? '' : '<w:b/>'), `<w:spacing w:before="${i ? 0 : 360}" w:after="0"/>`)),
      ...toc.map((x, i) => p('TM1', `${i ? '' : code}${x}${i === toc.length - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}`, i ? '' : '<w:spacing w:before="360" w:after="20" w:line="240" w:lineRule="auto"/>')),
      close(sect('cover', page.w, page.h)),
    ].join(''));
  }
  let open = '';
  const flush = () => { if (open) sections.push(open + close(sect('text', page.w, page.h))); open = ''; };
  for (const part of listed) {
    if (part.id === 'conclusion') flush();
    const rest = part.blocks.filter((b) => b.kind !== 'sheet');
    const sheets = part.blocks.filter((b): b is Extract<DocBlock, { kind: 'sheet' }> => b.kind === 'sheet');
    // The title of a part made only of sheets stands on a page of its own: an anchored sheet covers whatever is under it.
    open += title(part) + body(rest) + (rest.length ? '' : p('', run(sheets.map((x) => x.title).join(' · '))));
    if (sheets.length) flush();
    for (const b of sheets) {
      const d = images.get(b);
      sections.push(d ? close(sect('sheet', b.w, b.h), fullPage(d, b.title)) : p('PolisSource', run(`${b.title} : non dessinée dans ce fichier.`)) + close(sect('sheet', b.w, b.h)));
    }
  }
  flush();
  // The last section's page belongs to the document itself, not to a paragraph.
  let all = sections.join('');
  const last = all.lastIndexOf('<w:sectPr>');
  const props = all.slice(last, all.indexOf('</w:sectPr>', last) + 11);
  all = all.slice(0, last) + all.slice(last + props.length) + props;

  const number = s.pageNumbers ? field('PAGE', run('1')) : '';
  const width = page.w - 40;
  const parts: { name: string; data: Uint8Array | string }[] = [
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${[['styles', 'styles'], ['numbering', 'numbering'], ['settings', 'settings'], ['header1', 'header'], ['header2', 'header'], ['footer1', 'footer'], ['footer2', 'footer'], ['footer3', 'footer']].map(([f, t]) => `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(`${m.cover?.title || 'Dossier d’analyse'}, parcelle ${m.parcelId}`)}</dc:title><dc:creator>${xml(m.cover?.names ?? '')}</dc:creator><dc:language>fr-FR</dc:language></cp:coreProperties>` },
    { name: 'word/document.xml', data: `${HEAD}<w:document ${NS}><w:body>${all}</w:body></w:document>` },
    { name: 'word/styles.xml', data: stylesXml(s, accent) },
    { name: 'word/numbering.xml', data: `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:pStyle w:val="Listepuces"/><w:lvlText w:val="–"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="284" w:hanging="284"/></w:pPr><w:rPr><w:color w:val="${accent}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>` },
    { name: 'word/settings.xml', data: `${HEAD}<w:settings ${NS}><w:zoom w:percent="100"/><w:defaultTabStop w:val="454"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="fr-FR"/></w:settings>` },
    { name: 'word/header1.xml', data: `${HEAD}<w:hdr ${NS}>${p('En-tte', `${run(m.cover?.title || 'Dossier d’analyse')}<w:r><w:tab/></w:r>${run(`${m.place} · ${m.parcelId}`)}`, `<w:tabs><w:tab w:val="right" w:pos="${twip(width)}"/></w:tabs>`)}</w:hdr>` },
    { name: 'word/header2.xml', data: `${HEAD}<w:hdr ${NS}>${p('En-tte', '')}</w:hdr>` },
    { name: 'word/footer1.xml', data: `${HEAD}<w:ftr ${NS}>${plu ? p('Pieddepage', run(m.advice, '<w:b/>')) : ''}${p('Pieddepage', number, '<w:jc w:val="right"/>')}</w:ftr>` },
    { name: 'word/footer2.xml', data: `${HEAD}<w:ftr ${NS}>${p('Pieddepage', number, '<w:jc w:val="right"/>')}</w:ftr>` },
    { name: 'word/footer3.xml', data: `${HEAD}<w:ftr ${NS}>${p('Pieddepage', '')}</w:ftr>` },
    { name: 'word/_rels/document.xml.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` },
    ...media,
  ];
  return zip(parts);
}
