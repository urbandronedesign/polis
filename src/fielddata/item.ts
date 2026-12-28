/** One observation, open in the panel: its words, its place, its people. */

import { geocode, type GeocodeHit } from '../data/geocode';
import { line } from '../library/asset';
import { deliberate } from '../ui/deliberate';
import { clear, el } from '../ui/dom';
import { openBlur } from './blur';
import { metres } from './geo';
import type { FieldMap } from './map';
import { advice, MEASURES, readValue } from './measure';
import { KINDS, MAX, sayWhere, sensitive, words, type Item } from './model';
import { layPicture, type Pair } from './points';
import { details } from './show';
import type { Survey } from './survey';
import { goodTime } from './time';
import { around, placesIn, sayClock } from './words';

export interface ItemOptions { survey: Survey; map: FieldMap; url(i: Item, which: 'file' | 'ink'): Promise<string | null>; back(): void; open(id: string): void; touch(): string }

/**
 * Place for a transcription service of the school, later. None is called today: a voice never leaves this computer.
 * It would receive the sound after the person's click and the consent, and give back lines with their seconds.
 */
export type Transcriber = (voice: Uint8Array) => Promise<{ t: number; text: string }[]>;

export function createItemView(o: ItemOptions) {
  const { survey, map } = o;
  /** Points being laid, for one item at a time. */
  let laying: { id: string; pairs: Pair[]; pic: [number, number] | null } | null = null;
  let voice: { id: string; node: HTMLAudioElement } | null = null;
  const found = new Map<string, GeocodeHit[] | string>();

  const fr = (v: number) => (v < 1000 ? `${Math.round(v)} m` : `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`);
  const full = () => alert('Cette image n’a pas pu être gardée : le navigateur est peut-être plein. Rien n’a été changé.');
  const btn = (label: string, act: () => void, more: Record<string, string | boolean> = {}) => el('button', { type: 'button', class: 'btn', 'data-id': `b-${label}`, onclick: act, ...more }, label);

  function draw(i: Item): HTMLElement {
    if (voice && voice.id !== i.id) { voice.node.pause(); voice = null; }
    if (laying && laying.id !== i.id) laying = null;
    const set = (p: Partial<Item>, what?: string) => survey.patch(i.id, p, what);
    const title = el('input', { class: 'inp', type: 'text', maxlength: '120', value: i.title, 'data-id': 'title', onchange: () => set({ title: line(title.value, 120) }) });
    const text = el('textarea', { class: 'inp', rows: '4', maxlength: String(MAX.text), 'data-id': 'text', onchange: () => set({ text: words(text.value, MAX.text) }) }, i.text);
    const who = el('input', { class: 'inp', type: 'text', maxlength: '40', value: i.author ?? '', 'data-id': 'author', onchange: () => set({ author: line(who.value, 40) || undefined }) });
    const time = el('input', { class: 'inp', type: 'datetime-local', step: '60', value: i.time?.slice(0, 16) ?? '', 'data-id': 'time', onchange: () => { if (!time.value) set({ time: undefined, timeBy: undefined }); else if (goodTime(time.value)) set({ time: `${time.value.slice(0, 16)}:00`, timeBy: 'main' }); } });
    const field = (label: string, node: Node) => el('label', { class: 'fd-field' }, label, node);
    const held = sensitive(i);
    return el('section', { class: 'fd-one', 'aria-label': KINDS[i.kind] },
      el('div', { class: 'fd-row' }, btn('Retour', o.back), el('b', { class: 'fd-grow' }, i.before ? 'Prévision' : KINDS[i.kind])),
      i.before && el('p', { class: 'srcline' }, 'Faite avant la visite : elle reste à part des observations.'),
      ...picture(i, set),
      ...place(i),
      field('Titre', title), ...(i.measure ? measure(i, set) : []), ...(i.count ? [el('p', {}, ...details(i).slice(i.before ? 1 : 0, (i.before ? 1 : 0) + 2).flatMap((t) => [t, el('br')])), !i.vague && btn(i.count.across ? 'Changer la ligne' : 'Compté au passage d’une ligne', () => across(i))] : []),
      field(i.kind === 'entretien' ? 'Ce qui a été dit (sans nom de personne)' : 'Texte', text),
      ...(i.kind === 'entretien' ? talk(i, set) : []),
      ...tags(i),
      field('Date et heure', time), field('Relevé par (prénom)', who),
      held.length > 0 && el('p', { class: 'missing' }, `Ne sort pas de la version à partager : ${held.join(', ')}.`),
      el('label', { class: 'fd-check' }, el('input', { type: 'checkbox', checked: !!i.hidden, 'data-id': 'hidden', onchange: (e) => set({ hidden: (e.target as HTMLInputElement).checked || undefined }) }), ' Ne pas partager'),
      el('label', { class: 'fd-check' }, el('input', { type: 'checkbox', checked: !!i.before, 'data-id': 'before', onchange: (e) => set({ before: (e.target as HTMLInputElement).checked || undefined }) }), ' Prévu avant la visite, pas observé'),
      deliberate(btn('Effacer', () => {}), 'Effacer cet élément', () => { o.back(); survey.erase([i.id]); }));
  }

  function picture(i: Item, set: (p: Partial<Item>, what?: string) => void): Node[] {
    if (i.kind !== 'photo' && i.kind !== 'croquis') return [];
    const add = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => { const f = add.files?.[0]; if (f) void survey.addPicture(i.id, f).then((bad) => { if (bad) say.textContent = bad; }, full); } });
    const say = el('p', { class: 'srcline', role: 'status' });
    if (!i.file) return [el('p', { class: 'missing' }, 'Pas d’image ici : seules la position et l’heure ont été lues.'), add, btn('Ajouter l’image', () => add.click()), say];
    const img = el('img', { class: 'fd-pic', alt: i.title || KINDS[i.kind], draggable: 'false' });
    void o.url(i, 'file').then((u) => { if (u) img.src = u; else img.replaceWith(el('p', { class: 'missing' }, 'Image absente de ce navigateur. Rouvrez le fichier de projet (.polis) qui la contient, ou ajoutez-la de nouveau.')); });
    const frame = el('div', { class: 'fd-frame' }, img);
    const out: Node[] = [frame];
    if (laying) out.push(...points(i, frame, img));
    const blur = btn('Flouter', () => { void survey.picture(i).then((b) => { if (b) openBlur(b, (s) => { if (s) void survey.replacePicture(i.id, s, { faces: 'floutes' }).catch(full); }); }); });
    out.push(el('div', { class: 'fd-row' }, blur, i.kind === 'photo' && i.faces !== 'floutes' && btn(i.faces === 'aucun' ? 'Vérifiée : personne' : 'Ni visage ni plaque', () => set({ faces: i.faces === 'aucun' ? undefined : 'aucun' }), { 'aria-pressed': String(i.faces === 'aucun'), class: `btn${i.faces === 'aucun' ? ' on' : ''}` })));
    if (i.kind === 'photo') out.push(el('p', { class: 'srcline' }, i.faces === 'floutes' ? 'Floutée : la photo d’origine n’est plus dans Polis. Vérifiez qu’il ne reste ni visage ni plaque lisible.' : i.faces ? '' : 'Regardez la photo : visage ou plaque lisible ? Floutez, ou dites qu’il n’y en a pas. Polis ne les cherche pas à votre place.'),
      btn('C’est un croquis', () => set({ kind: 'croquis' })));
    else if (!laying) out.push(el('div', { class: 'fd-row' }, !i.vague && btn(i.corners ? 'Reposer sur la carte par des repères' : 'Poser sur la carte par des repères', () => { laying = { id: i.id, pairs: [], pic: null }; o.open(i.id); }), !i.corners && !i.sheet && btn('C’est une photo', () => set({ kind: 'photo' }))),
      el('p', { class: 'srcline' }, i.sheet ? `Feuille ${i.sheet.number}, 1:${i.sheet.scale}.` : i.corners ? '' : 'Plan dessiné : posez-le par 2 à 4 repères. Vue en perspective : donnez le point de vue et la direction.'));
    return out;
  }

  /** A point on the drawing, then the same on the map, two to four times. */
  function points(i: Item, frame: HTMLElement, img: HTMLImageElement): Node[] {
    const l = laying!;
    const dots = () => { frame.querySelectorAll('.fd-dot').forEach((d) => d.remove()); [...l.pairs.map((p) => p.pic), ...(l.pic ? [l.pic] : [])].forEach(([x, y], k) => frame.append(el('span', { class: 'fd-dot mono', style: `left:${(x / img.naturalWidth) * 100}%;top:${(y / img.naturalHeight) * 100}%` }, String(k + 1)))); };
    if (img.complete && img.naturalWidth) dots(); else img.addEventListener('load', dots, { once: true });
    frame.classList.add('aim');
    frame.addEventListener('click', (e) => {
      if (l.pairs.length >= 4 || !img.naturalWidth) return;
      const r = img.getBoundingClientRect();
      l.pic = [((e.clientX - r.left) / r.width) * img.naturalWidth, ((e.clientY - r.top) / r.height) * img.naturalHeight];
      dots();
      map.ask(`Repère ${l.pairs.length + 1} : ${o.touch().toLowerCase()} le même endroit sur la carte.`, (at) => { l.pairs.push({ pic: l.pic!, at }); l.pic = null; o.open(i.id); }, () => { l.pic = null; dots(); });
    });
    const got = img.naturalWidth ? layPicture(l.pairs, img.naturalWidth, img.naturalHeight) : null;
    const n = l.pairs.length;
    // Drawn before the picture has its size: once more, and only once.
    if (n > 1 && !img.naturalWidth) img.addEventListener('load', () => { if (laying === l) o.open(i.id); }, { once: true });
    return [
      el('p', {}, n < 2 ? `${o.touch()} sur le dessin un endroit facile à retrouver (un angle de bâtiment, un carrefour), puis le même sur la carte. ${n} repère${n > 1 ? 's' : ''} sur 2 à 4 : choisissez-les loin les uns des autres.`
        : !got ? 'Ces repères sont trop proches : recommencez avec des endroits plus éloignés.'
          : got.error === null ? 'Deux repères : le dessin se pose toujours, mais l’erreur est inconnue. Un troisième la donne.' : `Erreur : environ ${fr(got.error)}.${got.worst !== null ? ` Le repère ${got.worst + 1} s’accorde mal avec les autres : vérifiez-le.` : got.error > 15 ? ' C’est beaucoup : le dessin n’est pas à l’échelle, ou un repère est faux.' : ''}`),
      el('div', { class: 'fd-row' }, got && el('button', { type: 'button', class: 'btn primary', 'data-id': 'lay', onclick: () => {
        const c = got.corners;
        laying = null;
        void survey.setInk(i.id, c, { at: [(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2], how: 'points', error: got.error }).catch(full);
      } }, 'Poser le croquis'), n > 0 && btn('Retirer le dernier repère', () => { l.pairs.pop(); o.open(i.id); }), btn('Arrêter', () => { laying = null; map.cancel(); o.open(i.id); }))];
  }

  function place(i: Item): Node[] {
    const out: (Node | false)[] = [el('p', { class: i.where ? 'fd-where' : 'missing' }, `${sayWhere(i)}.`)];
    const far = i.where ? metres(i.where.at, survey.centre) : 0;
    if (far > 5000) out.push(el('p', { class: 'missing' }, `À ${fr(far)} de la parcelle étudiée.`));
    if (i.vague) return [...out, el('p', { class: 'srcline' }, 'La vraie position n’est plus dans Polis.')] as Node[];
    out.push(el('div', { class: 'fd-row' }, btn(i.where ? 'Déplacer' : 'Placer', () => map.ask(`${o.touch()} le bon endroit sur la carte.`, (at, error) => { survey.placeAt(i.id, { at, how: 'main', error }); o.open(i.id); })),
      i.first && i.where?.how === 'main' && btn('Remettre où Polis l’avait trouvé', () => survey.patch(i.id, { where: i.first!, first: undefined }, 'Position remise')),
      !i.where && 'geolocation' in navigator && btn('Là où je suis', () => navigator.geolocation.getCurrentPosition((p) => survey.placeAt(i.id, { at: [p.coords.longitude, p.coords.latitude], how: 'ici', error: p.coords.accuracy }), () => alert('Cet appareil n’a pas donné sa position.'), { enableHighAccuracy: true, timeout: 15_000 }))));
    if (i.where && !i.corners && (i.kind === 'photo' || i.kind === 'croquis')) {
      const say = el('span', { class: 'mono' }, i.dir === undefined ? 'non donnée' : `${Math.round(i.dir)}°`);
      const d = el('input', { type: 'range', min: '0', max: '359', step: '1', value: String(Math.round(i.dir ?? 0)), 'data-id': 'dir', 'aria-label': 'Direction de la vue, en degrés depuis le nord', oninput: () => { say.textContent = `${d.value}°`; }, onchange: () => survey.patch(i.id, { dir: Number(d.value), dirBy: 'main' }) });
      out.push(el('label', { class: 'fd-field' }, el('span', {}, 'Direction de la vue : ', say, i.dirBy === 'appareil' ? ' (boussole de l’appareil, à 10 ou 20° près)' : ''), d));
    }
    if (i.where) out.push(el('details', { class: 'fd-more' }, el('summary', {}, 'C’est chez quelqu’un ?'), el('p', { class: 'srcline' }, 'Rendez la position floue : Polis oublie le point exact, sans retour possible. Le texte et l’image peuvent encore montrer l’adresse : relisez-les.'),
      el('div', { class: 'fd-row' }, ...([50, 100] as const).map((by) => deliberate(btn(`À ${by} m près`, () => {}), `Oublier la position exacte et la garder à ${by} m près`, () => survey.blurPlace(i.id, by))))));
    return out.filter((x): x is Node => !!x);
  }

  function across(i: Item): void {
    map.ask(`${o.touch()} un bout de la ligne.`, (a) => map.ask(`${o.touch()} l’autre bout.`, (b, error) => {
      survey.patch(i.id, { count: { ...i.count!, across: [a, b] }, where: { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], how: 'main', error } }, 'Ligne donnée');
    }));
  }

  function measure(i: Item, set: (p: Partial<Item>) => void): Node[] {
    const m = i.measure!;
    const what = el('select', { class: 'inp', 'data-id': 'what', onchange: () => { const [w, unit] = what.value.split('|'); set({ measure: { ...m, what: w, unit } }); } },
      ...MEASURES.map(([w, u]) => el('option', { value: `${w}|${u}`, selected: w === m.what }, w)));
    const value = el('input', { class: 'inp', type: 'text', inputmode: 'decimal', value: String(m.value).replace('.', ','), 'data-id': 'value', onchange: () => { const v = readValue(value.value); if (v !== null) set({ measure: { ...m, value: v } }); else value.value = String(m.value).replace('.', ','); } });
    return [el('label', { class: 'fd-field' }, 'Mesure', what), el('label', { class: 'fd-field' }, `Valeur (${m.unit})`, value),
      el('p', { class: 'srcline' }, advice(m.what))];
  }

  function tags(i: Item): Node[] {
    return survey.data.layers.map((l) => {
      const now = i.tags[l.id];
      const give = (v: string | number | undefined) => { const { [l.id]: _, ...rest } = i.tags; survey.patch(i.id, { tags: v === undefined ? rest : { ...rest, [l.id]: v } }); };
      const list = l.form === 'classes' ? l.classes.map((c) => [c.id, c.name] as const) : l.form === 'echelle' ? Array.from({ length: l.scale!.max - l.scale!.min + 1 }, (_, k) => [l.scale!.min + k, String(l.scale!.min + k)] as const) : [];
      const word = l.form === 'mots' && el('input', { class: 'inp', type: 'text', maxlength: '80', value: String(now ?? ''), 'data-id': `w-${l.id}`, 'aria-label': l.name, onchange: (e) => give(line((e.target as HTMLInputElement).value, 80) || undefined) });
      return el('fieldset', { class: 'fd-tags' }, el('legend', {}, l.question || l.name), l.scale && (l.scale.low || l.scale.high) && el('p', { class: 'srcline' }, `${l.scale.min} : ${l.scale.low || '…'} ; ${l.scale.max} : ${l.scale.high || '…'}`),
        word || el('div', { class: 'fd-chips' }, ...list.map(([v, name]) => el('button', { type: 'button', class: `chip${now === v ? ' on' : ''}`, 'aria-pressed': String(now === v), 'data-id': `g-${l.id}-${v}`, onclick: () => give(now === v ? undefined : v) }, name))));
    });
  }

  function talk(i: Item, set: (p: Partial<Item>, what?: string) => void): Node[] {
    const c = i.consent ?? { given: false, what: '' };
    const what = el('input', { class: 'inp', type: 'text', maxlength: '300', value: c.what, placeholder: 'texte sans nom, dans le dossier d’école', 'data-id': 'consent', onchange: () => set({ consent: { ...c, what: line(what.value, 300) } }) });
    const yes = (v: boolean, label: string) => el('button', { type: 'button', class: `chip${c.given === v && (v || c.what) ? ' on' : ''}`, 'aria-pressed': String(c.given === v), 'data-id': `y-${v}`, onclick: () => set({ consent: { ...c, given: v } }) }, label);
    const out: Node[] = [el('fieldset', { class: 'fd-tags' }, el('legend', {}, 'La personne est-elle d’accord ?'), el('div', { class: 'fd-chips' }, yes(true, 'Oui'), yes(false, 'Non, ou pas demandé')), el('label', { class: 'fd-field' }, 'D’accord pour quoi ?', what),
      el('p', { class: 'srcline' }, 'Dites qui vous êtes et à quoi cela sert. Ne notez ni nom, ni adresse, ni numéro. La personne peut changer d’avis : effacez alors l’entretien.'))];
    if (i.file) {
      voice ??= { id: i.id, node: el('audio', { controls: true, preload: 'metadata' }) };
      const node = voice.node;
      if (!node.src) void o.url(i, 'file').then((u) => { if (u) node.src = u; });
      const mark = el('input', { class: 'inp fd-grow', type: 'text', maxlength: '1000', 'data-id': 'mark', placeholder: 'Ce qui est dit ici', 'aria-label': 'Note à cet instant' });
      out.push(node, el('div', { class: 'fd-row' }, mark, btn('Noter à cet instant', () => { const t = words(mark.value, 1000); if (t) set({ marks: [...(i.marks ?? []), { t: node.currentTime, text: t }].sort((a, b) => a.t - b.t) }); })),
        el('p', { class: 'srcline' }, 'Une voix reconnaît une personne : l’enregistrement ne sort jamais dans la version à partager. Polis ne transcrit pas.'),
        deliberate(btn('Effacer la voix, garder les notes', () => {}), 'Effacer l’enregistrement et garder les notes', () => { voice?.node.pause(); voice = null; survey.forgetBack(); set({ file: undefined }); }));
    }
    if (i.marks?.length) out.push(el('ul', { class: 'fd-marks' }, ...i.marks.slice(0, 80).map((m, k) => el('li', {}, i.file ? el('button', { type: 'button', class: 'btn mono', 'aria-label': `Écouter à ${sayClock(m.t)}`, onclick: () => { if (voice) { voice.node.currentTime = m.t; void voice.node.play(); } } }, sayClock(m.t)) : el('span', { class: 'mono' }, sayClock(m.t)), el('span', {}, m.text), el('button', { type: 'button', class: 'btn', 'aria-label': `Retirer la note à ${sayClock(m.t)}`, onclick: () => set({ marks: i.marks!.filter((_, n) => n !== k) }, 'Note retirée') }, '×')))));
    const all = [i.text, ...(i.marks ?? []).map((m) => m.text)].join('\n');
    const named = placesIn(all);
    if (named.length) out.push(el('details', { class: 'fd-more', open: true }, el('summary', {}, `Lieux cités (${named.length})`), el('p', { class: 'srcline' }, 'Trouvés dans le texte sur cet ordinateur. Si vous touchez « Chercher », ces mots seuls, avec le nom de la ville, partent au service d’adresses de l’IGN.'),
      el('ul', { class: 'fd-list' }, ...named.map((p) => {
        const box = el('li', { class: 'fd-place' });
        const redraw = () => {
          clear(box);
          const hits = found.get(p.words);
          box.append(el('b', {}, p.words), btn('Chercher', () => { void look(p.words).then(redraw); }, { 'data-id': `s-${p.words}`, 'aria-label': `Chercher ${p.words}` }));
          if (typeof hits === 'string') box.append(el('p', { class: 'muted' }, hits));
          else hits?.forEach((h) => box.append(el('div', { class: 'fd-row' }, el('span', { class: 'fd-grow' }, `${h.label}, à ${fr(metres([h.lon, h.lat], survey.centre))}${h.type === 'housenumber' ? '' : ' (une rue ou un lieu entier : position approchée)'}`),
            btn('Placer l’entretien', () => { survey.placeAt(i.id, { at: [h.lon, h.lat], how: 'adresse', error: h.type === 'housenumber' ? 15 : null }); o.open(i.id); }, { disabled: !!i.vague }),
            btn('Noter ici ce qui en est dit', () => { const n = survey.make({ kind: 'note', title: p.words, text: `« ${around(all, p.at)} »`, where: { at: [h.lon, h.lat], how: 'adresse', error: h.type === 'housenumber' ? 15 : null }, author: i.author, time: i.time, timeBy: i.timeBy, ...((!c.given || !c.what) && { hidden: true as const }) }); survey.addItem(n); }))));
        };
        redraw();
        return box;
      }))));
    return out;
  }
  async function look(q: string): Promise<void> {
    try {
      const near = (await geocode(`${q} ${survey.town}`, 4)).map((h) => ({ h, d: metres([h.lon, h.lat], survey.centre) })).filter((x) => x.d < 30_000 && x.h.type !== 'municipality').sort((a, b) => a.d - b.d).slice(0, 3);
      found.set(q, near.length ? near.map((x) => x.h) : 'Aucune adresse de ce nom près d’ici.');
    } catch { found.set(q, 'Le service d’adresses de l’IGN ne répond pas : placez à la main.'); }
  }

  return { draw, dispose() { voice?.node.pause(); voice = null; } };
}
