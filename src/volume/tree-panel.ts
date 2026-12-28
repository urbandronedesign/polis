/** Trees of the site in words: the card shown at the pointer, and the panel's list of species. */

import { el, clear } from '../ui/dom';
import { usesFingers } from '../ui/touch';
import { describe, DOUBTFUL, PRIVATE_TREES, sourceText, summary } from '../data/trees';
import type { Protections } from '../data/trees/protected';
import type { Decor, Tree } from './maquette';
import { codesOf, existing, inGroupOrder, named, ROOTS_NOTE, speciesList, symbol, type LegendSpecies } from './tree-draw';

const NS = 'http://www.w3.org/2000/svg';
const share = (n: number, of: number): string => `${Math.round((100 * n) / of)} %`;

function icon(s: LegendSpecies): SVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-9 -9 18 18');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = symbol(s.colour, s.habit, 7.6, 1.3);
  return svg;
}

/** Name, Latin name, then each fact with where it comes from. */
export function treeCard(t: Tree): HTMLElement {
  if (t.planted) {
    const { height, crown } = t.planted.supposed;
    const m = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m`;
    return el('div', { class: 'vw-treecard' }, el('strong', {}, t.record?.name ?? ''), t.record?.latin ? el('em', {}, t.record.latin) : null,
      el('p', {}, 'Arbre planté par vous, dans le projet.'),
      el('p', {}, `Hauteur : ${m(t.height)} `, el('span', { class: 'muted' }, height ? 'taille supposée' : 'choisie par vous')),
      el('p', {}, `Couronne : ${m(2 * (t.crown?.radius ?? 0))} `, el('span', { class: 'muted' }, crown ? 'taille supposée' : 'choisie par vous')));
  }
  const d = describe(t.record, t.lidar, t.crown);
  return el('div', { class: 'vw-treecard' },
    el('strong', {}, d.title), d.latin ? el('em', {}, d.latin) : null,
    ...d.lines.map((l) => el('p', {}, `${l.label} : ${l.value} `, el('span', { class: 'muted' }, l.from))),
    ...(!t.known ? [el('p', {}, 'Hauteur non renseignée')] : []),
    ...d.remarks.map((r) => el('p', { class: 'vw-remark' }, r)),
    ...(d.link ? [el('p', {}, el('a', { href: d.link, target: '_blank', rel: 'noopener' }, 'Fiche de la ville (PDF)'))] : []));
}

/** The pointer's card over one view. */
export function cardOver(host: HTMLElement): (t: Tree | null, x: number, y: number) => void {
  const tip = el('div', { class: 'vw-tip vw-tree', hidden: true });
  host.append(tip);
  let shown: Tree | null = null;
  return (t, x, y) => {
    tip.hidden = !t;
    if (!t) { shown = null; return; }
    if (t !== shown) { shown = t; tip.replaceChildren(treeCard(t)); }
    const [w, h] = [tip.offsetWidth, tip.offsetHeight];
    tip.style.transform = `translate(${Math.max(4, x + 16 + w > host.clientWidth ? x - w - 12 : x + 16)}px, ${Math.max(4, Math.min(y + 12, host.clientHeight - h - 4))}px)`;
  };
}

export interface TreePanel {
  root: HTMLElement;
  /** Null: not asked for yet. */
  set(decor: Decor | null, trees: Tree[]): void;
  /** Said while loading, or when there is nothing to show. */
  say(text: string): void;
  /** Protected trees and green spaces of the planning document. Null while they load. */
  setProtected(p: Protections | null): void;
  /** Keeps a tree's card in the panel: for touch, and for reading at leisure. */
  read(t: Tree | null): void;
}

export function treePanel(on: { load(): void; pick(key: string | null): void; essences(shown: boolean): void; roots(shown: boolean): void }): TreePanel {
  const guarded = el('div', {});
  const body = el('div', {});
  const reading = el('div', { role: 'status' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Arbres et essences'), body, reading, guarded);
  let pick: string | null = null;
  let coloured = false;
  let rooted = false;
  const ask = (label: string) => el('button', { class: 'btn', onclick: () => on.load() }, label);
  body.append(ask('Lister les arbres'));

  function choose(key: string | null): void {
    pick = key === pick ? null : key;
    root.querySelectorAll<HTMLElement>('[data-species]').forEach((b) => { b.classList.toggle('on', b.dataset.species === pick); b.setAttribute('aria-pressed', String(b.dataset.species === pick)); });
    on.pick(pick);
  }
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pick) { e.stopPropagation(); choose(null); } });

  return {
    root,
    say(text) { clear(body); body.append(el('p', { class: 'srcline' }, text)); },
    setProtected(p) {
      if (!p) return void guarded.replaceChildren(el('p', { class: 'srcline' }, 'Protections du PLU autour du site : chargement…'));
      const row = (x: Protections['items'][number]) => el('p', {}, x.label, el('span', { class: 'muted' }, ` · type ${x.type}${x.count > 1 ? ` · ${x.count} objets` : ''} · ${x.metres < 1 ? 'sur la parcelle ou contre elle' : `le plus proche à ${x.metres} m environ`} `),
        x.link ? el('a', { href: x.link, target: '_blank', rel: 'noopener' }, 'Document') : el('span', { class: 'muted' }, 'document non indiqué'));
      guarded.replaceChildren(
        ...(p.failed.length ? [el('p', { class: 'missing' }, `Protections du PLU non récupérées : ${p.failed.join(', ')}. La liste est incomplète.`), ask('Réessayer')] : []),
        p.items.length
          ? el('details', { class: 'rule' }, el('summary', {}, el('span', {}, `Arbres et espaces verts protégés autour (${p.items.length})`)), ...p.items.map(row),
            el('p', { class: 'srcline' }, 'Libellés publiés au Géoportail de l’urbanisme, dans les 400 m du dessin. Ce que chacun impose est dans le document : à lire et à vérifier. Aide à la lecture, pas un avis juridique.'))
          : el('p', { class: 'srcline' }, p.failed.length ? '' : 'Géoportail de l’urbanisme : aucune protection d’arbre ou d’espace vert publiée ici. Le règlement écrit peut en contenir : à vérifier.'));
    },
    read(t) { reading.replaceChildren(...(t ? [treeCard(t)] : [])); },
    set(decor, given) {
      const trees = existing(given);
      clear(body);
      if (!decor?.forest) return void body.append(ask('Lister les arbres'));
      const f = decor.forest;
      const down = f.register.state === 'failed' || f.osm.state === 'failed';
      if (down) body.append(el('p', { class: 'missing' }, `Non récupéré : ${f.missing.join(', ')}. La liste est incomplète.`), ask('Réessayer'));
      if (!trees.length) {
        body.append(el('p', {}, down ? 'Aucun arbre reçu.' : 'Aucun arbre indiqué ici.'), el('p', { class: 'srcline' }, sourceText(f)));
        return;
      }
      const listed = trees.flatMap((t) => (t.record ? [t.record] : []));
      const s = summary(listed);
      const list = speciesList(trees, codesOf(trees));
      const alone = trees.length - listed.length;
      const all = listed.length - s.doubtful;
      const fact = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
      body.append(fact('Arbres recensés', all.toLocaleString('fr-FR')));
      if (all) body.append(fact('Essence connue', `${s.species} (${share(s.species, all)})`));
      if (s.genus) body.append(fact('Genre seul', `${s.genus} (${share(s.genus, all)})`));
      if (s.unknown) body.append(fact('Essence non renseignée', `${s.unknown} (${share(s.unknown, all)})`));
      if (alone) body.append(fact('Sommets de végétation vus par le LiDAR seul', String(alone)));
      if (s.doubtful) body.append(fact(DOUBTFUL, String(s.doubtful)));
      if (listed.some((t) => t.girth)) {
        const box = el('input', { type: 'checkbox', onchange: () => { rooted = (box as HTMLInputElement).checked; on.roots(rooted); } }) as HTMLInputElement;
        box.checked = rooted;
        body.append(el('label', { class: 'rv-check' }, box, 'Zone racinaire sur le plan'), el('p', { class: 'srcline', hidden: !rooted }, `Cercle de douze fois le diamètre du tronc, quand il est connu (usage britannique BS 5837). ${ROOTS_NOTE} Indicatif, à faire vérifier par un arboriste.`));
        box.addEventListener('change', () => { (box.parentElement!.nextElementSibling as HTMLElement).hidden = !rooted; });
      }
      if (s.species + s.genus) {
        const told = s.caduc + s.persistant;
        body.append(fact('Feuillage caduc', told ? `${share(s.caduc, told)} (${told} connus)` : 'non renseigné'));
        body.append(fact('Les plus présentes', s.top.slice(0, 3).map((e) => `${e.name} (${e.count})`).join(', ')));
        if (s.remarkable) body.append(fact('Remarquables', String(s.remarkable)));
        const box = el('input', { type: 'checkbox', onchange: () => { coloured = (box as HTMLInputElement).checked; on.essences(coloured); } }) as HTMLInputElement;
        box.checked = coloured;
        body.append(el('label', { class: 'rv-check' }, box, 'Colorer la 3D par groupe d’essences'),
          el('details', { class: 'rule' }, el('summary', {}, el('span', {}, `Liste des essences (${list.filter((x) => named(x.key)).length})`)),
            el('p', { class: 'srcline' }, usesFingers() ? 'Touchez une essence : elle garde sa couleur, les autres pâlissent. Touchez encore : toutes.' : 'Un clic garde cette essence en couleur et pâlit les autres. Second clic ou Échap : toutes.'),
            el('div', { class: 'vw-species' }, ...inGroupOrder(list).map((x) => el('button', { type: 'button', class: `vw-sp${x.key === pick ? ' on' : ''}`, 'data-species': x.key, 'aria-pressed': String(x.key === pick), onclick: () => choose(x.key) },
              icon(x), el('span', { class: 'mono' }, x.code), el('span', { class: 'vw-spname' }, x.name, x.latin && x.latin !== x.name ? el('em', {}, x.latin) : ''),
              el('span', { class: 'mono vw-spnum' }, String(x.count), el('span', { class: 'muted' }, x.heights ? (Math.round(x.heights[0]) === Math.round(x.heights[1]) ? `${Math.round(x.heights[0])} m` : `${Math.round(x.heights[0])}–${Math.round(x.heights[1])} m`) : 'h ?')))))));
      } else body.append(el('p', { class: 'srcline' }, 'Aucune source ne donne l’essence de ces arbres : à relever sur place.'));
      body.append(el('p', { class: 'srcline' }, `${sourceText(f)}${alone ? ' Sommets vus par le LiDAR HD de l’IGN seul : surtout dans les cours et jardins, pas forcément des arbres.' : ''} ${PRIVATE_TREES}`));
    },
  };
}
