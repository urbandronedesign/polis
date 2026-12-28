/**
 * The three typographic styles, in millimetres and points. The fonts come with Polis, under the SIL Open Font License:
 * it allows them to be embedded in a document (texts of the licences in ./fonts). Paper is always white.
 */

import archivo from './fonts/archivo-latin-400-normal.woff2?url';
import archivoI from './fonts/archivo-latin-400-italic.woff2?url';
import archivo6 from './fonts/archivo-latin-600-normal.woff2?url';
import archivo8 from './fonts/archivo-latin-800-normal.woff2?url';
import mono from './fonts/ibm-plex-mono-latin-400-normal.woff2?url';
import plex from './fonts/ibm-plex-sans-latin-400-normal.woff2?url';
import plexI from './fonts/ibm-plex-sans-latin-400-italic.woff2?url';
import plex6 from './fonts/ibm-plex-sans-latin-600-normal.woff2?url';
import serif from './fonts/source-serif-4-latin-400-normal.woff2?url';
import serifI from './fonts/source-serif-4-latin-400-italic.woff2?url';
import serif6 from './fonts/source-serif-4-latin-600-normal.woff2?url';
import climateCss from '../styles/climate.css?raw';
import { greyed } from './model';
import { PAGE } from './paper';
import type { Settings } from './saved';
import { SIZES, type StyleId } from './sections';

const face = (family: string, weight: number, url: string, style = 'normal') => `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:url("${url}") format("woff2")}`;
const FACES: Record<StyleId, string[]> = {
  atelier: [face('Polis Plex', 400, plex), face('Polis Plex', 400, plexI, 'italic'), face('Polis Plex', 600, plex6), face('Polis Mono', 400, mono)],
  revue: [face('Polis Serif', 400, serif), face('Polis Serif', 400, serifI, 'italic'), face('Polis Serif', 600, serif6)],
  affiche: [face('Polis Archivo', 400, archivo), face('Polis Archivo', 400, archivoI, 'italic'), face('Polis Archivo', 600, archivo6), face('Polis Archivo', 800, archivo8)],
};
/** Loaded before anything is measured. */
export const FONTS: Record<StyleId, string[]> = {
  atelier: ['400 10pt "Polis Plex"', 'italic 400 10pt "Polis Plex"', '600 10pt "Polis Plex"', '400 10pt "Polis Mono"'],
  revue: ['400 10pt "Polis Serif"', 'italic 400 10pt "Polis Serif"', '600 10pt "Polis Serif"'],
  affiche: ['400 10pt "Polis Archivo"', 'italic 400 10pt "Polis Archivo"', '600 10pt "Polis Archivo"', '800 10pt "Polis Archivo"'],
};

export { PAGE };

const STYLE: Record<StyleId, string> = {
  atelier: `
:root{--font:"Polis Plex","Segoe UI",Arial,sans-serif;--figures:"Polis Mono",Consolas,monospace;--lab:46mm}
h2{font-size:1.5em;font-weight:600;letter-spacing:-.01em;line-height:1.2;padding:2.6mm 0 2mm;margin:7mm 0 1mm;border-top:.45mm solid var(--ink)}
h3{font-size:1em;font-weight:600;margin:4.5mm 0 1mm var(--lab);color:var(--accent)}
p,.li,.num,blockquote,.tb,.figs,.pic{margin-left:var(--lab)}
.kv{display:grid;grid-template-columns:calc(var(--lab) - 4mm) 1fr;column-gap:4mm;border-bottom:.15mm solid var(--line)}
.kv .k{color:var(--soft)}.kv .v{font-weight:600}.kv .src{grid-column:2}
.cover h1{font-size:34pt;font-weight:600;letter-spacing:-.025em;line-height:1.05}
.cover .rule{height:.45mm;background:var(--ink)}
.A3{--lab:0mm}.A3 .kv{grid-template-columns:36mm 1fr}`,
  revue: `
:root{--font:"Polis Serif",Georgia,"Times New Roman",serif;--figures:var(--font);--lab:34mm}
.pg{font-size:1.06em}
.col>*{margin-left:var(--lab)}
h2{font-size:2.5em;font-weight:400;letter-spacing:-.015em;line-height:1.1;color:var(--accent);margin:12mm 0 4.5mm}
h3{font-size:1.18em;font-weight:400;font-style:italic;margin:5mm 0 1.2mm}
.kv{display:block;padding-left:4mm;text-indent:-4mm}
.kv .k{font-style:italic;color:var(--soft)}.kv .k::after{content:" · "}.kv .src{display:block;text-indent:0}
p{line-height:1.6}
.cover h1{font-size:44pt;font-weight:400;letter-spacing:-.025em;line-height:1.02;color:var(--accent)}
.cover .rule{height:0}
.A3{--lab:0mm}`,
  affiche: `
:root{--font:"Polis Archivo","Arial Narrow",Arial,sans-serif;--figures:var(--font);--lab:0mm}
.pg.txt::before{content:"";position:absolute;inset:0 0 auto;height:7mm;background:var(--accent)}
h2{font-size:3em;font-weight:800;letter-spacing:-.035em;line-height:.98;margin:11mm 0 4mm}
h3{font-size:1.25em;font-weight:800;margin:5mm 0 1.2mm;color:var(--accent)}
.kv{display:grid;grid-template-columns:52mm 1fr;column-gap:5mm;align-items:baseline;border-bottom:.5mm solid var(--line)}
.kv .k{font-weight:600}.kv .src{grid-column:2}
.kv.short .v{font-size:1.75em;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.pg.cover{background:var(--accent);color:#fff;--soft:#fff;--line:#ffffff88;--ink:#fff}
.cover h1{font-size:60pt;font-weight:800;letter-spacing:-.045em;line-height:.9}
.cover .rule{height:1.6mm;background:#fff}.cover .logo{background:#fff;padding:3mm}
.cover .shape path{stroke:#fff;fill:#ffffff22}
.A3 .kv{grid-template-columns:40mm 1fr}`,
};

export function cssOf(s: Settings): string {
  const pt = SIZES.find((x) => x.id === s.size)!.pt;
  const p = PAGE[s.format];
  const css = `
${FACES[s.style].join('\n')}
:root{--ink:#1c1b16;--soft:#55503f;--line:#cfc9ba;--tint:#f3f1ea;--accent:${s.accent};--pt:${pt}pt}
@page{size:${p.w}mm ${p.h}mm;margin:0}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;color:var(--ink);font-family:var(--font);font-size:var(--pt);line-height:1.45;font-variant-numeric:tabular-nums;hyphens:manual}
.pg{position:relative;width:${p.w}mm;height:${p.h}mm;overflow:hidden;background:#fff;break-after:page;break-inside:avoid}
.pg:last-child{break-after:auto}
.pg.full{width:auto;height:auto}
.pg.full img{display:block}
.run{position:absolute;left:20mm;right:20mm;top:10.5mm;display:flex;justify-content:space-between;gap:8mm;font-size:7.5pt;color:var(--soft)}
.cols{position:absolute;left:20mm;right:20mm;top:20mm;bottom:23mm;display:grid;grid-template-columns:repeat(${p.cols},minmax(0,1fr));column-gap:13mm}
.col{height:100%;overflow:hidden;min-width:0}
.col>:first-child{margin-top:0}
.foot{position:absolute;left:20mm;right:20mm;bottom:9mm;display:flex;justify-content:space-between;align-items:flex-end;gap:10mm;font-size:7.5pt;line-height:1.35;color:var(--soft)}
.foot .adv{max-width:${s.format === 'A4' ? 150 : 300}mm;color:var(--ink);font-weight:600}
.foot .no{margin-left:auto;font-size:9pt;color:var(--ink)}
.full .foot{left:10mm;right:10mm;bottom:2.4mm}
h1,h2,h3,p{margin-top:0}h1,h2,h3{text-wrap:balance}
p{margin-bottom:2.4mm;orphans:2;widows:2}
.kv{padding-top:1.5mm;padding-bottom:1.5mm}.kv .v,.src,.li,p,.num,blockquote{overflow-wrap:anywhere}.kv+p{margin-top:2.4mm}
.src,.small{font-size:.8em;line-height:1.35;color:var(--soft)}
.li{position:relative;padding-left:4.5mm;margin-bottom:1.1mm}.li::before{content:"–";position:absolute;left:0;color:var(--accent)}
.li.cont::before{content:none}
.num{display:grid;grid-template-columns:8mm 1fr;font-size:.82em;line-height:1.4;margin-bottom:1mm}.num b{font-weight:600;color:var(--accent)}
sup{font-size:.62em;line-height:0;vertical-align:.55em;color:var(--accent);font-weight:600;margin-left:.12em}
blockquote{margin-top:2mm;margin-bottom:3mm;margin-right:0;padding:0 0 0 4mm;border-left:.6mm solid var(--accent);font-style:italic}
blockquote cite{display:block;margin-top:1mm;font-size:.8em;font-style:normal;color:var(--soft)}
.mention{font-size:.82em;color:var(--soft)}.mention.open{color:var(--ink);font-weight:600;border:.3mm dashed var(--ink);padding:2mm 3mm;margin-bottom:4mm}
.gone{color:var(--soft);font-style:italic}
.tb table{border-collapse:collapse;width:100%;font-size:.78em;line-height:1.3;margin:2mm 0 3mm}
.tb th,.tb td{text-align:right;padding:1mm 1.2mm;border-bottom:.15mm solid var(--line);font-weight:400}.tb :is(th,td):first-child{text-align:left}.tb thead th{border-bottom:.4mm solid var(--ink);font-weight:600;vertical-align:bottom}
.figs{display:grid;grid-template-columns:${s.format === 'A4' ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)'};gap:4mm 6mm;margin-top:3mm;margin-bottom:3mm;font-size:.85em}.figs figure,.figs>div{margin:0;min-width:0}.figs svg{max-width:100%;height:auto}
.pic{margin-top:3mm;margin-bottom:5mm}.pic img{display:block;max-width:100%;max-height:115mm}.pic .cap{margin-top:1.5mm;font-size:.85em}.pic .cap b{font-weight:600}
.cover .in{position:absolute;inset:24mm 20mm 20mm;display:flex;flex-direction:column}
.cover h1{margin:0 0 6mm;max-width:${s.format === 'A4' ? 165 : 260}mm;overflow-wrap:anywhere}
.cover .place{font-size:15pt;line-height:1.3;margin:0}.cover .parcel{font-size:11pt;color:var(--soft);margin:1mm 0 0}
.cover .logo{align-self:flex-end;margin-bottom:12mm}.cover .logo img{display:block;max-width:55mm;max-height:24mm}
.cover .shape{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:2mm}.cover .shape path{fill:${s.style === 'revue' ? 'none' : 'var(--tint)'};stroke:var(--accent);stroke-width:.6;stroke-linejoin:round}.cover .shape p{margin:0;font-size:8pt;color:var(--soft)}
.cover .rule{margin:0 0 4mm}
.cover .low{display:grid;grid-template-columns:${s.format === 'A4' ? '1fr 1fr' : '1fr 2fr'};gap:10mm;align-items:end}
.cover .who p{margin:0;overflow-wrap:anywhere}.cover .who p:first-child{font-weight:600}
.toc{font-size:9pt;line-height:1.5;${s.format === 'A3' ? 'columns:2;column-gap:12mm;' : ''}}.toc div{display:flex;justify-content:space-between;gap:4mm;border-bottom:.15mm solid var(--line);break-inside:avoid}
${climateCss}
:root{--surface:#fff;--muted:#55503f;--faint:#928b79;--hairline:#d9d3c4;--wr-1:#5f8bb0;--font-mono:var(--figures);--r-chip:0;--cl-h0:#d3a57a;--cl-h1:#c08048;--cl-h2:#a5612d;--cl-h3:#84451c;--cl-h4:#5f2e10;--cl-h5:#3a1a07}
:root:root{--cl-h0:#d3a57a;--cl-h1:#c08048;--cl-h2:#a5612d;--cl-h3:#84451c;--cl-h4:#5f2e10;--cl-h5:#3a1a07}
${STYLE[s.style]}
@media screen{html{background:transparent;overflow:hidden}body{padding:5mm;display:flex;flex-direction:column;align-items:center;gap:5mm}.pg{flex:none;box-shadow:0 .3mm 2mm #0004}}`;
  return s.grey ? greyed(css) : css;
}
