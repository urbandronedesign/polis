/** The « Mise en page » side of the window: every setting, the maps and the pictures. Buttons only: no dragging. */

import type { ParcelDossier } from '../plu/fetch';
import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import { mapList } from './maps';
import { readLogo, readPicture } from './pictures';
import { MAX_MAPS, MAX_PICTURES, type SavedDocument, type Settings } from './saved';
import { ACCENTS, PARTS, SIZES, STYLES } from './sections';

export function createLayout(o: {
  dossier(): ParcelDossier; get(): SavedDocument; set(d: SavedDocument): void; say(t: string): void;
  /** Address of a kept picture, for its small view. */
  thumb(sha: string): Promise<string | null>;
}): { side: HTMLElement; draw(): void } {
  const side = el('div', { class: 'doc-side' });
  const open = new Set<string>();
  const set = (s: Partial<Settings>, again = true) => { const d = o.get(); o.set({ ...d, settings: { ...d.settings, ...s } }); if (again) draw(); };
  const say = (what: string) => (e: Error) => o.say(`${what} : ${e.message}.`);

  /** One choice among a few, as buttons. */
  const pick = <T extends string>(name: string, all: readonly { id: T; title: string }[], now: T, to: (v: T) => void) => el('div', { class: 'doc-field', role: 'group', 'aria-label': name }, el('span', {}, name),
    el('div', { class: 'cm-tabs' }, ...all.map((x) => el('button', { class: x.id === now ? 'btn on' : 'btn', type: 'button', 'data-key': `${name}-${x.id}`, 'aria-pressed': String(x.id === now), onclick: () => to(x.id) }, x.title))));
  const check = (label: string, on: boolean, to: (v: boolean) => void) => { const i = el('input', { type: 'checkbox', checked: on, 'data-key': label, onchange: () => to(i.checked) }); return el('label', { class: 'cm-field' }, i, label); };
  const typed = (label: string, value: string, max: number, to: (v: string) => void, hint = '') => {
    const i = el('input', { class: 'inp', maxlength: max, autocomplete: 'off', placeholder: hint, 'data-key': label, oninput: () => to(i.value) });
    i.value = value;
    return el('label', { class: 'doc-typed' }, el('span', {}, label), i);
  };
  const file = (label: string, accept: string, many: boolean, take: (f: File[]) => void) => {
    const i = el('input', { type: 'file', accept, multiple: many, hidden: true, onchange: () => { take([...(i.files ?? [])]); i.value = ''; } });
    return el('span', {}, i, el('button', { class: 'btn', type: 'button', 'data-key': label, onclick: () => i.click() }, label));
  };
  const fold = (id: string, title: string, note: string, ...inside: (Node | null)[]) => {
    const d = el('details', { class: 'rule', open: open.has(id), ontoggle: () => { if (d.open) open.add(id); else open.delete(id); } }, el('summary', {}, el('span', {}, title), el('span', { class: 'muted' }, note)), ...inside);
    return d;
  };

  function parts(s: Settings): HTMLElement {
    const move = (i: number, by: number) => {
      const all = [...s.parts];
      [all[i], all[i + by]] = [all[i + by], all[i]];
      set({ parts: all });
      const again = side.querySelector<HTMLButtonElement>(`[data-key="${all[i + by].id}${by}"]`);
      (again?.disabled ? side.querySelector<HTMLElement>(`[data-key="${all[i + by].id}${-by}"]`) : again)?.focus();
    };
    return el('ol', { class: 'doc-order' }, ...s.parts.map((p, i) => {
      const { title } = PARTS.find((x) => x.id === p.id)!;
      const arrow = (by: number, sign: string, name: string) => el('button', { class: 'btn', type: 'button', 'data-key': `${p.id}${by}`, disabled: !s.parts[i + by], 'aria-label': `${name} « ${title} »`, onclick: () => move(i, by) }, sign);
      return el('li', { class: p.on ? '' : 'off' }, check(title, p.on, (on) => set({ parts: s.parts.map((x) => (x.id === p.id ? { ...x, on } : x)) })), arrow(-1, '↑', 'Monter'), arrow(1, '↓', 'Descendre'));
    }));
  }

  function maps(s: Settings): HTMLElement[] {
    return mapList(o.dossier()).map((g) => el('fieldset', { class: 'doc-maps' }, el('legend', { class: 'eyebrow' }, g.name), ...g.maps.map((m) => {
      const on = s.maps.find((x) => x.id === m.id);
      const box = check(m.title, !!on, (v) => {
        if (v && s.maps.length >= MAX_MAPS) { o.say(`${MAX_MAPS} cartes au plus dans un dossier.`); return draw(); }
        // In the order of the list, whatever the order of the clicks.
        const ids = mapList(o.dossier()).flatMap((x) => x.maps.map((y) => y.id));
        set({ maps: (v ? [...s.maps, { id: m.id, scale: m.best }] : s.maps.filter((x) => x.id !== m.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) });
      });
      if (!on) return el('div', { class: 'doc-map' }, box);
      const scale = el('select', { class: 'cm-select', 'aria-label': `Échelle de « ${m.title} »`, 'data-key': `echelle-${m.id}`, onchange: () => set({ maps: s.maps.map((x) => (x.id === m.id ? { ...x, scale: Number(scale.value) } : x)) }) },
        ...m.scales.map((v) => el('option', { value: v, selected: v === on.scale }, `1:${v}`)));
      return el('div', { class: 'doc-map' }, box, scale);
    })));
  }

  function pictures(d: SavedDocument): HTMLElement {
    const change = (sha: string, p: Partial<{ title: string; caption: string; source: string }>) => {
      const now = o.get();
      o.set({ ...now, pictures: now.pictures.map((x) => (x.file.sha256 === sha ? { ...x, title: p.title ?? x.title, caption: p.caption ?? x.caption, file: { ...x.file, source: p.source ?? x.file.source } } : x)) });
    };
    return el('div', {},
      el('p', { class: 'srcline' }, 'Photos, croquis, images du volume. Pas d’image de la « Vue réaliste » : Google l’interdit. Le lieu et la date écrits par l’appareil sont enlevés.'),
      ...d.pictures.map((p, i) => {
        const img = el('img', { alt: '' });
        void o.thumb(p.file.sha256).then((url) => { if (url) img.src = url; else img.replaceWith(el('p', { class: 'missing' }, 'Image absente de cet ordinateur.')); });
        const move = (by: number) => { const all = [...o.get().pictures]; [all[i], all[i + by]] = [all[i + by], all[i]]; o.set({ ...o.get(), pictures: all }); draw(); };
        return el('div', { class: 'doc-picture' }, img, el('div', {},
          typed('Titre', p.title, 120, (v) => change(p.file.sha256, { title: v })), typed('Légende', p.caption, 300, (v) => change(p.file.sha256, { caption: v })), typed('Source', p.file.source, 200, (v) => change(p.file.sha256, { source: v }), 'Auteur, site, date'),
          el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', disabled: !i, 'data-key': `haut-${p.file.sha256}`, 'aria-label': 'Monter l’image', onclick: () => move(-1) }, '↑'), el('button', { class: 'btn', type: 'button', disabled: i === d.pictures.length - 1, 'data-key': `bas-${p.file.sha256}`, 'aria-label': 'Descendre l’image', onclick: () => move(1) }, '↓'),
            deliberate(el('button', { class: 'btn', type: 'button' }, 'Retirer'), `Retirer l’image « ${p.title || 'sans titre'} » du dossier, avec sa légende`, () => { o.set({ ...o.get(), pictures: o.get().pictures.filter((x) => x.file.sha256 !== p.file.sha256) }); draw(); }))));
      }),
      el('div', { class: 'actions' }, file('Ajouter des images', 'image/png,image/jpeg,image/webp', true, (files) => void (async () => {
        const id = o.dossier().parcel.id;
        for (const f of files) {
          if (o.get().pictures.length >= MAX_PICTURES) { o.say(`${MAX_PICTURES} images au plus dans un dossier.`); break; }
          const p = await readPicture(id, f, { name: f.name, title: f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').slice(0, 120) }).catch((e: Error) => { say(f.name)(e); return null; });
          if (p && !o.get().pictures.some((x) => x.file.sha256 === p.file.sha256)) o.set({ ...o.get(), pictures: [...o.get().pictures, p] });
        }
        draw();
      })())));
  }

  function draw(): void {
    const d = o.get();
    const s = d.settings;
    const had = side.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const cover = (c: Partial<Settings['cover']>, again = false) => set({ cover: { ...o.get().settings.cover, ...c } }, again);
    side.replaceChildren(
      pick('Format', [{ id: 'A4', title: 'A4 vertical' }, { id: 'A3', title: 'A3 horizontal' }] as const, s.format, (format) => set({ format })),
      el('div', { class: 'doc-field', role: 'group', 'aria-label': 'Style' }, el('span', {}, 'Style'), el('div', { class: 'doc-styles' }, ...STYLES.map((x) => el('button', { class: `doc-style ${x.id}${x.id === s.style ? ' on' : ''}`, type: 'button', 'data-key': `style-${x.id}`, 'aria-pressed': String(x.id === s.style), onclick: () => set({ style: x.id }) }, el('strong', {}, x.title), el('span', {}, x.says))))),
      el('div', { class: 'doc-field', role: 'group', 'aria-label': 'Couleur' }, el('span', {}, 'Couleur'), el('div', { class: 'cm-tabs' }, ...ACCENTS.map((x) => el('button', { class: x.id === s.accent ? 'btn on' : 'btn', type: 'button', 'data-key': `couleur-${x.id}`, 'aria-pressed': String(x.id === s.accent), onclick: () => set({ accent: x.id }) }, el('i', { class: 'doc-dot', style: `background:${x.id}` }), x.title)))),
      pick('Texte', SIZES, s.size, (size) => set({ size })),
      check('Imprimer en noir et blanc', s.grey, (grey) => set({ grey })),
      check('Numéros de page', s.pageNumbers, (pageNumbers) => set({ pageNumbers })),
      fold('couverture', 'Couverture', s.cover.on ? '' : 'sans',
        check('Mettre une couverture', s.cover.on, (on) => cover({ on }, true)),
        typed('Titre', s.cover.title, 120, (title) => cover({ title })), typed('Prénoms', s.cover.names, 200, (names) => cover({ names }), 'Lina et Sam'), typed('Cours', s.cover.course, 160, (course) => cover({ course })), typed('Date', s.cover.date, 40, (date) => cover({ date }), new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })),
        el('div', { class: 'actions' }, file(s.cover.logo ? 'Changer le logo' : 'Ajouter le logo de l’école', 'image/png,image/jpeg,image/webp', false, ([f]) => { if (f) void readLogo(f).then((logo) => cover({ logo }, true)).catch(say('Logo')); }),
          s.cover.logo ? el('button', { class: 'btn', type: 'button', onclick: () => cover({ logo: '' }, true) }, 'Retirer le logo') : null)),
      fold('parties', 'Parties et ordre', `${s.parts.filter((p) => p.on).length} sur ${s.parts.length}`, parts(s)),
      fold('cartes', 'Cartes', s.maps.length ? `${s.maps.length} choisie${s.maps.length > 1 ? 's' : ''}` : 'aucune', el('p', { class: 'srcline' }, 'Chaque carte prend une page, à l’échelle vraie. Imprimez à 100 %.'), ...maps(s)),
      fold('images', 'Vues et images', d.pictures.length ? String(d.pictures.length) : 'aucune', pictures(d)));
    if (had) side.querySelector<HTMLElement>(`[data-key="${CSS.escape(had)}"]`)?.focus();
  }
  return { side, draw };
}
