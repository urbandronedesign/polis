// The Polis icon, « L'axonométrie » : a P that is a building with its courtyard, in colour, and in one ink for black and white.
// `node design/icons/icon.mjs` writes every drawing and polis.html. All points fall on whole pixels at 16, so small sizes stay sharp.
import fs from 'node:fs';
import path from 'node:path';
const dir = import.meta.dirname;
const OUT = [[8, 8], [36, 8], [44, 16], [44, 28], [36, 36], [20, 36], [20, 48], [8, 48]];
const COURT = [[20, 16], [20, 28], [32, 28], [32, 16]]; // turned the other way: a hole
const DEPTH = 8;
// The tones also differ in grey, for a print without colour.
const C = { ground: '#16150f', front: '#f6f5f2', side: '#6e97bf', under: '#8db2d8', slope: '#4d7ba6', court: '#4d7ba6', deep: '#2f5170', floor: '#e0a94f' };

const poly = (pts) => 'M' + pts.map((q) => q.join(' ')).join('L') + 'Z';
const p = (d, fill, more = '') => `<path d="${d}" fill="${fill}"${more}/>`;
const FRONT = poly(OUT) + poly(COURT);
/** The walls that are seen when the volume goes back by `d`, down and to the right. */
const walls = (ring, d) => ring.map((q, i) => [q, ring[(i + 1) % ring.length]]).filter(([q, r]) => r[1] - q[1] > r[0] - q[0])
  .map(([q, r]) => ({ d: poly([q, r, [r[0] + d, r[1] + d], [q[0] + d, q[1] + d]]), flat: q[1] === r[1], upright: q[0] === r[0], from: q.join(' '), to: r.join(' ') }));
const wrap = (body, ground) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ground ? `<rect width="64" height="64" rx="14" fill="${ground}"/>` : ''}${body}</svg>\n`;
const centred = (body) => `<g transform="translate(2 0)">${body}</g>`; // the drawing is 44 wide

/** `d`: how deep the courtyard looks. Shallower when small, or its floor would vanish. */
function colour(d) {
  const wall = (w, tone) => p(w.d, tone, ` stroke="${tone}" stroke-width=".2"`);
  return p(poly(COURT), C.floor) + walls(COURT, d).map((w) => wall(w, w.flat ? C.court : C.deep)).join('')
    + walls(OUT, DEPTH).map((w) => wall(w, w.flat ? C.under : w.upright ? C.side : C.slope)).join('') + p(FRONT, C.front, ' fill-rule="evenodd"');
}
/** One ink, no grey: a thin gap tells the faces apart, and the courtyard is left empty. Without the folds when small. */
function ink(tone, gap = 2, folds = true) {
  const seen = walls(OUT, DEPTH), starts = new Set(seen.map((w) => w.from));
  const lines = folds ? seen.filter((w) => starts.has(w.to)).map((w) => `M${w.to}l${DEPTH + 2} ${DEPTH + 2}`).join('') : '';
  return `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><path d="M0 0H64V64H0Z" fill="#fff"/><path d="${poly(OUT)}" stroke="#000" stroke-width="${gap * 2}"/><path d="${lines || 'M0 0'}" stroke="#000" stroke-width="${gap}"/></mask>`
    + `<g mask="url(#m)">${seen.map((w) => p(w.d, tone, ` stroke="${tone}" stroke-width=".2"`)).join('')}</g>` + p(FRONT, tone, ' fill-rule="evenodd"');
}
const files = {
  polis: [centred(colour(DEPTH)), colour(4), C.ground],
  'polis-noir-et-blanc': [centred(ink('#fff')), ink('#fff', 3, false), '#000'],
  'polis-noir': [centred(ink('#000')), ink('#000', 3, false)], 'polis-blanc': [centred(ink('#fff')), ink('#fff', 3, false)],
};
for (const [name, [big, small, ground]] of Object.entries(files)) {
  fs.writeFileSync(path.join(dir, `${name}.svg`), wrap(big, ground));
  fs.writeFileSync(path.join(dir, `${name}-small.svg`), wrap(small, ground));
}
const row = (title, bg, fg, n, more = '') => `<section style="background:${bg};color:${fg}"><b>${title}</b><div>${[160, 64, 48, 32, 24, 16].map((s) => `<img src="${n}${s <= 24 ? '-small' : ''}.svg" width="${s}" height="${s}" alt="" style="${more}">`).join('')}</div></section>`;
fs.writeFileSync(path.join(dir, 'polis.html'), `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Polis : icône</title><style>body{margin:0;padding:24px;background:#777;font:14px "IBM Plex Sans",system-ui;display:grid;grid-template-columns:repeat(auto-fit,minmax(520px,1fr));gap:12px}section{padding:18px;border-radius:6px}div{display:flex;gap:18px;align-items:flex-end;margin-top:12px}</style>
${row('Couleur, fond sombre', '#202124', '#fff', 'polis')}${row('Couleur, fond clair', '#fff', '#000', 'polis')}${row('La couleur, imprimée en gris', '#fff', '#000', 'polis', 'filter:grayscale(1)')}${row('Noir et blanc, dans son carré', '#fff', '#000', 'polis-noir-et-blanc')}${row('Encre noire seule', '#fff', '#000', 'polis-noir')}${row('Blanc seul', '#000', '#fff', 'polis-blanc')}</html>`);
