/**
 * « Autres… » beside the backgrounds of the map: a short list of what the person's accounts and servers give.
 * « Connecteurs »: the page where accounts and servers are set up, with what each provider offers for nothing.
 */

import './connectors.css';
import type { ParcelMap } from '../map/map';
import { el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { backgroundsOf, keepStyles, ownStyles, signer, trial, wmsLayers, type Background } from './background';
import { connectors, newId } from './client';
import type { Auth, ConnectorsState, Shown } from './model';
import { CHECKED, PROVIDERS, type Provider } from './providers';
import { limitOf, setLimitOf, used } from './usage';

type OwnShown = Exclude<Shown, { kind: 'service' }>;
const MAPBOX_LOGO = new URL('./mapbox-logo.svg', import.meta.url).href;
const LOGOS = {
  mapbox: { src: MAPBOX_LOGO, href: 'https://www.mapbox.com/', name: 'Mapbox' },
  maptiler: { src: 'https://api.maptiler.com/resources/logo.svg', href: 'https://www.maptiler.com/', name: 'MapTiler' },
};
const n = (v: number) => v.toLocaleString('fr-FR');
const link = (text: string, href: string) => el('a', { href, target: '_blank', rel: 'noopener' }, text);

export function mountConnectors(button: HTMLButtonElement, map: ParcelMap) {
  let state: ConnectorsState = { list: [], encrypted: true };
  let shown: string | null = null;
  let note = '';
  /** The last background asked for wins, even when its key comes late. */
  let asked = 0;
  const pressed = (on: boolean) => { button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); };

  async function show(b: Background): Promise<void> {
    note = '';
    const mine = ++asked;
    const sign = await signer(b, () => { note = `La limite du mois est atteinte pour ${b.of} : aucune autre image n’est demandée. Vous pouvez la changer dans « Gérer les connecteurs ».`; openMenu(); });
    if (mine !== asked) return;
    map.showPrivate({ ...b, logo: b.logo && LOGOS[b.logo] }, sign, (status) => {
      if (shown !== b.id) return;
      note = status === 401 || status === 403 ? `${b.of} refuse la clé pour cette carte.` : status === 404 ? `${b.of} n’a pas d’image ici, ou ne connaît pas cette carte.` : status === 429 ? `${b.of} demande d’attendre : trop de demandes.` : `${b.of} ne donne pas d’image. Essayez le connecteur dans « Gérer les connecteurs ».`;
      openMenu();
    });
    shown = b.id;
    document.querySelectorAll('.baselayer [data-base]').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
    pressed(true);
  }
  document.querySelectorAll<HTMLButtonElement>('.baselayer [data-base]').forEach((x) => x.addEventListener('click', () => { asked++; shown = null; note = ''; pressed(false); }));
  /** What is on the map was erased, or its key was. */
  function drop(id: string): void {
    if (shown?.split('/')[0] === id) document.querySelector<HTMLElement>('.baselayer [data-base="plan"]')?.click();
  }

  // --- the short list ---
  const menu = el('div', { class: 'cx-menu', popover: 'auto', role: 'dialog', 'aria-label': 'Fonds de vos comptes et de vos serveurs' });
  document.body.append(menu);
  function drawMenu(problem = ''): void {
    const all = backgroundsOf(state.list);
    const groups = [...new Set(all.map((b) => b.of))];
    menu.replaceChildren(
      note ? el('p', { class: 'cx-note', role: 'status' }, note) : '',
      problem ? el('p', { class: 'cx-note', role: 'alert' }, problem) : '',
      ...groups.map((g) => el('section', {}, el('h3', {}, g), ...all.filter((b) => b.of === g).map((b) =>
        el('button', { type: 'button', class: 'cx-pick', 'aria-pressed': String(b.id === shown), onclick: () => { menu.hidePopover(); void show(b).catch((e: Error) => { note = e.message; openMenu(); }); } }, b.name)))),
      all.length || problem ? '' : el('p', { class: 'srcline' }, 'Ajoutez ici les cartes de vos comptes (Mapbox, MapTiler, ArcGIS…) ou d’un serveur de votre école.'),
      el('button', { type: 'button', class: 'btn', onclick: () => { menu.hidePopover(); void openConnectors(); } }, 'Gérer les connecteurs…'),
    );
  }
  function openMenu(problem = ''): void {
    drawMenu(problem);
    const r = button.getBoundingClientRect();
    Object.assign(menu.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - 328))}px`, top: `${r.bottom + 4}px`, maxHeight: `${innerHeight - r.bottom - 12}px` });
    if (!menu.matches(':popover-open')) menu.showPopover();
  }
  async function pick(): Promise<void> {
    try { state = await connectors.list(); openMenu(); } catch (e) { openMenu((e as Error).message); }
    menu.querySelector<HTMLElement>('button')?.focus();
  }

  // --- the page ---
  const body = el('div', { class: 'cx-body' });
  const page = el('dialog', { 'aria-labelledby': 'cx-title', id: 'connectors-page' }, pageHead('cx-title', 'Connecteurs', () => page.close()), body);

  async function openConnectors(): Promise<void> {
    openPage(page);
    try { state = await connectors.list(); } catch (e) { return body.replaceChildren(el('p', { class: 'cx-note', role: 'alert' }, (e as Error).message)); }
    draw();
  }
  const setOf = (id: string) => state.list.find((c) => c.id === id);

  function draw(): void {
    body.replaceChildren(
      el('p', { class: 'cx-lead' }, 'Reliez Polis aux cartes de vos propres comptes, ou au serveur cartographique de votre école. ',
        'Ces fonds servent à regarder : ils ne changent ni les analyses ni les règles du PLU, et n’entrent pas dans les planches et documents. ',
        state.encrypted ? 'Vos clés sont chiffrées par Windows, pour votre compte.' : 'Vos clés restent en mémoire : il faudra les redonner au prochain démarrage.'),
      el('h2', {}, 'Comptes chez un fournisseur'),
      el('p', { class: 'srcline' }, `Parts gratuites lues sur les sites des fournisseurs le ${CHECKED}. Elles changent : vérifiez-les avant de créer un compte. Une clé partagée par une classe additionne les demandes de tous.`),
      el('div', { class: 'cx-cards' }, ...[...PROVIDERS].sort((a, b) => Number(!!setOf(b.id)) - Number(!!setOf(a.id))).map(card)),
      el('h2', {}, 'Vos serveurs'),
      el('p', { class: 'srcline' }, 'Un service WMS, ou des images en carreaux (XYZ, WMTS, ArcGIS Server) avec {z}, {x} et {y} dans l’adresse. Seul Polis, sur cet ordinateur, connaît le mot de passe.'),
      el('div', { class: 'cx-cards' }, ...state.list.filter((c): c is OwnShown => c.kind !== 'service').map((c) => own(c)), own()),
    );
  }
  /** Windows takes a second or two to encrypt what is left. */
  const erase = (id: string) => async (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    const say = b.closest('.cx-card')!.querySelector<HTMLElement>(':scope > .cx-status')!;
    b.disabled = true;
    say.textContent = 'Effacement…';
    drop(id);
    try { update(await connectors.remove(id)); } catch (x) { b.disabled = false; say.textContent = (x as Error).message; }
  };
  const update = (next: ConnectorsState) => { state = next; draw(); };

  function card(p: Provider): HTMLElement {
    const on = !!setOf(p.id);
    const status = el('p', { class: 'cx-status', role: 'status' });
    const input = el('input', { id: `cx-${p.id}`, class: 'inp', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: p.hint });
    const again = () => document.getElementById(`cx-card-${p.id}`)?.querySelector<HTMLElement>('.cx-status');
    const test = async () => {
      const say = again() ?? status;
      say.textContent = 'Essai…';
      const wrong = await trial(backgroundsOf(state.list).find((b) => b.provider?.id === p.id)!).catch((e: Error) => e.message);
      say.textContent = wrong ?? (p.mute ? `${p.name} répond. Ce service ne dit pas si la clé est la bonne : vérifiez les demandes dans votre compte.` : `La clé fonctionne : les cartes ${p.name} sont dans « Autres… », au-dessus de la carte.`);
    };
    const save = async (e: Event) => {
      e.preventDefault();
      if (!input.value.trim()) return void input.focus();
      status.textContent = 'Enregistrement…';
      try {
        const next = await connectors.save(p.id, { key: input.value.trim() });
        drop(p.id); // its old key is in the map's requests
        update(next);
        await test();
      } catch (x) { status.textContent = (x as Error).message; }
    };
    const facts = el('dl', { class: 'cx-facts' },
      el('dt', {}, 'Gratuit'), el('dd', {}, p.free),
      el('dt', {}, 'Carte bancaire'), el('dd', {}, p.card === 'oui' ? 'demandée' : p.card === 'non' ? 'non demandée' : 'à vérifier à l’inscription'),
      el('dt', {}, 'À savoir'), el('dd', {}, p.note));
    return el('section', { class: `cx-card${on ? ' on' : ''}`, id: `cx-card-${p.id}`, 'aria-labelledby': `cx-h-${p.id}` },
      el('h3', { id: `cx-h-${p.id}` }, p.name, on ? el('span', { class: 'cx-on' }, 'relié') : null),
      el('p', {}, p.what), facts,
      el('p', { class: 'cx-links' }, link('Obtenir une clé', p.signup), ' · ', link('Tarifs', p.pricing)),
      el('form', { onsubmit: (e) => void save(e) },
        el('label', { for: `cx-${p.id}` }, on ? 'Remplacer la clé' : 'Votre clé'),
        el('div', { class: 'cx-row' }, input, el('button', { class: on ? 'btn' : 'btn primary', type: 'submit' }, 'Enregistrer et essayer'))),
      on ? linked(p, test) : null,
      status);
  }

  function linked(p: Provider, test: () => Promise<void>): HTMLElement {
    const count = el('span', {}, `${n(used(p.id))} image${used(p.id) > 1 ? 's demandées' : ' demandée'} ce mois-ci depuis cet ordinateur.`);
    const max = el('input', { id: `cx-max-${p.id}`, class: 'inp mono', type: 'number', min: 0, step: 1000, value: limitOf(p), onchange: () => {
      if (max.value.trim()) setLimitOf(p, Number(max.value)); // emptied by mistake, it must not become 0
      max.value = String(limitOf(p));
    } });
    const styles = p.own ? el('input', { id: `cx-own-${p.id}`, class: 'inp', placeholder: p.own.example, spellcheck: 'false', autocomplete: 'off' }) : null;
    const wrong = el('p', { class: 'cx-status', role: 'status' });
    const add = (e: Event) => {
      e.preventDefault();
      const id = p.own!.read(styles!.value);
      if (!id) { wrong.textContent = `Forme attendue : ${p.own!.example}`; return; }
      const before = ownStyles(p).map((s) => s.id);
      keepStyles(p, [...before, id]);
      wrong.textContent = 'Essai…';
      // The map says nothing of an image that does not exist: it is asked here.
      void trial(backgroundsOf(state.list).find((b) => b.id === `${p.id}/${id}`)!).then((bad) => {
        if (!bad) return draw();
        if (!before.includes(id)) keepStyles(p, before);
        wrong.textContent = bad;
      });
    };
    return el('div', { class: 'cx-linked' },
      el('label', { for: `cx-max-${p.id}` }, 'Limite d’images par mois'),
      el('div', { class: 'cx-row' }, max, count),
      p.own ? el('form', { onsubmit: add }, el('label', { for: `cx-own-${p.id}` }, p.own.label), el('div', { class: 'cx-row' }, styles, el('button', { class: 'btn', type: 'submit' }, 'Ajouter')), wrong) : null,
      ...ownStyles(p).map((s) => el('p', { class: 'cx-row' }, el('span', { class: 'cx-name' }, s.name), el('button', { class: 'btn', type: 'button', 'aria-label': `Retirer ${s.name}`, onclick: () => { keepStyles(p, ownStyles(p).map((x) => x.id).filter((x) => x !== s.id)); draw(); } }, 'Retirer'))),
      el('div', { class: 'cx-row' },
        el('button', { class: 'btn', type: 'button', onclick: () => void test() }, 'Essayer'),
        el('button', { class: 'btn', type: 'button', onclick: (e) => void erase(p.id)(e) }, 'Effacer la clé')));
  }

  /** A server of the person; without `c`, the form to add one. */
  function own(c?: OwnShown): HTMLElement {
    const id = c?.id ?? newId();
    const at = (name: string) => `cx-${id}-${name}`;
    const text = (name: string, label: string, value = '', more: Record<string, string> = {}) => {
      const input = el('input', { id: at(name), class: 'inp', value, autocomplete: 'off', spellcheck: 'false', ...more });
      return { input, box: el('div', { class: 'cx-field' }, el('label', { for: at(name) }, label), input) };
    };
    const choice = <T extends string>(name: string, label: string, options: Record<T, string>, value: T) => {
      const input = el('select', { id: at(name), class: 'inp' }, ...(Object.entries(options) as [T, string][]).map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
      return { input, box: el('div', { class: 'cx-field' }, el('label', { for: at(name) }, label), input) };
    };
    const kind = choice('kind', 'Type', { wms: 'Service WMS', xyz: 'Carreaux {z}/{x}/{y}' }, c?.kind ?? 'wms');
    const name = text('name', 'Nom', c?.name, { placeholder: 'Orthophoto de l’école' });
    const url = text('url', 'Adresse', c?.url, { placeholder: 'https://…', inputmode: 'url' });
    const credit = text('credit', 'Crédit à afficher', c?.credit, { placeholder: 'Producteur, année' });
    const auth = choice<Auth>('auth', 'Accès', { none: 'Libre', query: 'Clé dans l’adresse', header: 'Clé dans un en-tête', bearer: 'Jeton (Bearer)', basic: 'Nom et mot de passe' }, c?.auth ?? 'none');
    const field = text('field', 'Nom', c?.field);
    const secret = text('secret', 'Clé', '', { type: 'password', ...(c?.hasKey ? { placeholder: 'Gardée. Remplir pour la changer.' } : {}) });
    const layers = text('layers', 'Couche', c?.layers);
    const list = el('datalist', { id: at('list') });
    layers.input.setAttribute('list', at('list'));
    layers.box.append(list);
    const status = el('p', { class: 'cx-status', role: 'status' });
    const fit = () => {
      const a = auth.input.value;
      field.box.hidden = a !== 'query' && a !== 'header' && a !== 'basic';
      field.box.querySelector('label')!.textContent = a === 'basic' ? 'Nom d’utilisateur' : a === 'header' ? 'Nom de l’en-tête' : 'Nom du paramètre';
      secret.box.hidden = a === 'none';
      secret.box.querySelector('label')!.textContent = a === 'basic' ? 'Mot de passe' : 'Clé';
      layers.box.hidden = kind.input.value !== 'wms' || !c;
    };
    auth.input.addEventListener('change', fit);
    kind.input.addEventListener('change', fit);
    fit();
    let version = c?.version ?? '1.3.0';
    const save = async (e: Event) => {
      e.preventDefault();
      status.textContent = 'Enregistrement…';
      try {
        const next = await connectors.save(id, { kind: kind.input.value, name: name.input.value, url: url.input.value, credit: credit.input.value, auth: auth.input.value, field: field.input.value, secret: secret.input.value, layers: layers.input.value, version });
        drop(id);
        update(next);
        const say = document.querySelector<HTMLElement>(`#cx-card-${id} .cx-status`);
        const b = backgroundsOf(state.list).find((x) => x.id === id);
        if (!say) return;
        if (!b) { say.textContent = 'Enregistré. Choisissez maintenant une couche.'; return void document.querySelector<HTMLElement>(`#cx-card-${id} .cx-layers`)?.click(); }
        say.textContent = 'Essai…';
        const c0 = map.map.getCenter();
        const z = Math.min(17, Math.max(1, Math.round(map.map.getZoom())));
        const lat = (c0.lat * Math.PI) / 180;
        say.textContent = (await trial(b, z, Math.floor(((c0.lng + 180) / 360) * 2 ** z), Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * 2 ** z))) ?? 'Ce serveur donne ses images : il est dans « Autres… », au-dessus de la carte.';
      } catch (x) { status.textContent = (x as Error).message; }
    };
    const ask = async () => {
      status.textContent = 'Lecture des couches…';
      try {
        const xml = await connectors.layers(id);
        const found = wmsLayers(xml);
        version = /<WMT_MS_Capabilities/i.test(xml) ? '1.1.1' : '1.3.0';
        list.replaceChildren(...found.map((l) => el('option', { value: l.name }, l.title)));
        status.textContent = found.length ? `${n(found.length)} couches. Choisissez-en une dans « Couche », puis enregistrez.` : 'Ce service ne donne aucune couche.';
        if (found.length) layers.input.focus();
      } catch (e) { status.textContent = (e as Error).message; }
    };
    return el('section', { class: `cx-card${c ? ' on' : ''}`, id: `cx-card-${id}`, 'aria-label': c?.name ?? 'Ajouter un serveur' },
      el('h3', {}, c?.name ?? 'Ajouter un serveur'),
      el('form', { onsubmit: (e) => void save(e) }, kind.box, name.box, url.box, auth.box, field.box, secret.box, layers.box, credit.box,
        el('div', { class: 'cx-row' },
          el('button', { class: 'btn primary', type: 'submit' }, c ? 'Enregistrer et essayer' : 'Ajouter'),
          c?.kind === 'wms' ? el('button', { class: 'btn cx-layers', type: 'button', onclick: () => void ask() }, 'Lire les couches') : null,
          c ? el('button', { class: 'btn', type: 'button', onclick: (e) => void erase(id)(e) }, 'Effacer') : null)),
      status);
  }

  return { pick, openConnectors };
}
