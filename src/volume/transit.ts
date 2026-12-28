/** "Transports" in the workshop: the switch, the figures and lists that say in words what the 3D view shows, and its key. */

import './transit.css';
import { NotCovered } from '../context/theme';
import { inkOn } from '../context/themes/transports/draw';
import { describeStop, lineNames, MODES, noun, type Network, type Stop } from '../context/themes/transports/network';
import { bandOf, MINUTES } from '../context/themes/transports/walk';
import type { Poly } from '../context/geo';
import { clear, el } from '../ui/dom';
import type { Frame } from './frame';
import type { Stage3D } from './scene3d';
import { HALF, type Ground, type Site3D } from './site3d';
import { count, every, hourText, HOURS, loadFeet, loadFrequency, loadNetwork, passagesText, rate, REACH, routesOf, stopsIn, vehicles, type Frequency, type Route } from './transit-data';
import { farBlocks, farGround, type Blocks } from './transit-far';
import { createTransitScene, OVER_THEME, WIDTH_PER_VEHICLE, type Target } from './transit-scene';

type Part<T> = { state: 'ok'; value: T } | { state: 'none' | 'failed'; text: string };
const part = async <T>(what: Promise<T>, missing: string): Promise<Part<T>> => {
  try {
    return { state: 'ok', value: await what };
  } catch (e) {
    return e instanceof NotCovered ? { state: 'none', text: e.message } : { state: 'failed', text: `${missing} (${(e as Error).name === 'TimeoutError' ? 'le service ne répond pas' : e instanceof TypeError ? 'connexion impossible' : (e as Error).message}).` };
  }
};
interface Loaded { net: Network; routes: Route[]; stops: Stop[]; freq: Part<Frequency>; feet: Part<Poly[][]>; ground: Ground | null }

const SHORT = { fer: 'Train ou RER', metro: 'Métro', tram: 'Tram', autre: 'Câble, navette ou bateau', bus: 'Bus' };
/** Waits shown in the key, in minutes. */
const KEY = [2.5, 5, 10, 30];

export function createTransit(o: { frame: Frame; stage: Stage3D; views: HTMLElement; wide: () => void }) {
  let on = false;
  let closed = false;
  let run = 0;
  let hour: number | null = null;
  let site: Site3D | null = null;
  let data: Loaded | null = null;
  let layer: ReturnType<typeof createTransitScene> | null = null;
  let pinned: Target = null;
  /** Kept while the workshop is open, so that switching off and on again asks nothing of IGN. */
  let far: { ground: Promise<Ground | null>; blocks: Promise<Blocks> | null } | null = null;
  let blocksNote = '';
  let hole: number = HALF;
  /** A theme colours the model: the lines are its context. */
  let beneath = false;
  let changed = () => {};

  const button = el('button', { class: 'btn', 'aria-pressed': 'false', title: 'Afficher les transports dans la 3D', onclick: () => toggle() }, 'Transports');
  const status = el('p', { class: 'srcline vt-status', role: 'status' });
  const body = el('div', { class: 'vt-body' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Transports autour du site'), status, body);
  root.hidden = true;
  const strip = el('div', { class: 'vw-legend vt-key', hidden: true, role: 'group', 'aria-label': 'Légende des transports' });
  o.views.append(strip);
  const tip = el('div', { class: 'vw-tip', hidden: true });
  o.stage.host.append(tip);

  const freq = () => (data?.freq.state === 'ok' ? data.freq.value : null);
  const when = () => (hour === null ? 'par jour de semaine' : `de ${hourText(hour)}`);
  const badge = (r: Route) => el('span', { class: 'vt-badge', style: `background:${r.color};color:${inkOn(r.color)};border-color:${r.color}` }, r.name);

  function say(t: Target): string {
    if (!t || !data) return '';
    if ('stop' in t) {
      const n = vehicles(t.stop, freq(), hour);
      return `${describeStop(data.net, t.stop)}${freq() ? ` · ${n === null ? 'passages non renseignés' : `${passagesText(n)} ${when()}`}` : ''}`;
    }
    return `${SHORT[t.route.mode]} ${t.route.name}${freq() ? ` · ${t.route.stops ? every(rate(t.route, freq(), hour), hour) : `sans arrêt à moins de ${REACH} m`}` : ''}`;
  }
  function hover(t: Target, x: number, y: number): void {
    tip.hidden = !t;
    layer?.setTarget(t ?? pinned);
    if (!t) return;
    tip.textContent = say(t);
    const [w, h] = [tip.offsetWidth, tip.offsetHeight];
    const host = o.stage.host;
    // Under the pointer: the sun-hours value takes the place above.
    tip.style.transform = `translate(${Math.max(4, Math.min(x + 14, host.clientWidth - w - 4))}px, ${Math.max(4, Math.min(y + 18, host.clientHeight - h - 4))}px)`;
  }

  function applyRates(): void {
    if (!data || !layer) return;
    const f = freq();
    layer.setRates(new Map(data.routes.map((r) => [r.key, r.stops ? rate(r, f, hour) : null])), f !== null);
    layer.setValues((s) => {
      const n = vehicles(s, f, hour);
      return n === null ? '' : n < 1 ? passagesText(n) : `${passagesText(n)}/${hour === null ? 'jour' : 'h'}`;
    }, (s) => vehicles(s, f, null));
  }

  // --- key under the views ---------------------------------------------------
  function drawKey(): void {
    clear(strip);
    if (!data) return;
    const f = freq();
    const rails = data.routes.filter((r) => r.mode !== 'bus' && (r.stops || !f));
    const item = (title: string, ...more: (Node | string)[]) => el('div', { class: 'vt-item' }, el('span', { class: 'vt-label' }, title), el('div', { class: 'vt-row' }, ...more));
    // Same proportions as the ribbons: 24 vehicles an hour are drawn 14 px wide.
    const px = (v: number) => (v * WIDTH_PER_VEHICLE * 14) / (24 * WIDTH_PER_VEHICLE);
    const line = (h: number, color = 'var(--ink)') => el('span', { class: 'vt-line', style: `height:${Math.max(1.5, h).toFixed(1)}px;background:${color}` });
    if (beneath && data.stops.length) {
      const dark = (h: number, color: string) => { const l = line(h, color); l.classList.add('edged'); return l; };
      strip.append(item(f ? `Attente dans un sens, ${hour === null ? 'de 7 h à 19 h' : hourText(hour)}` : 'Lignes, largeur fixe', ...(f ? KEY.map((m) => el('span', { class: 'vt-pair' }, dark(px(60 / m) * 0.7, OVER_THEME.rail), `${m.toLocaleString('fr-FR')} min`)) : [])));
      if (rails.length) strip.append(el('span', { class: 'vt-pair' }, dark(5, OVER_THEME.rail), 'train, métro, tram'));
      if (data.routes.some((r) => r.mode === 'bus')) strip.append(el('span', { class: 'vt-pair' }, dark(4, OVER_THEME.bus), 'bus'));
      strip.append(el('button', { class: 'chip', onclick: () => layer?.district() }, 'Voir le quartier'));
      return;
    }
    if (!data.stops.length) strip.append(item('Transports', el('span', {}, `aucun arrêt connu à moins de ${REACH} m`)));
    else if (f) {
      strip.append(item('Largeur : temps entre deux véhicules, dans un sens', ...KEY.map((m) => el('span', { class: 'vt-pair' }, line(px(60 / m)), `${m.toLocaleString('fr-FR')} min`))));
    } else {
      strip.append(item('Rubans', el('span', {}, data.freq.state === 'failed' ? 'largeur fixe : fréquence non récupérée' : 'largeur fixe : fréquence non disponible ici')));
    }
    if (data.routes.length) strip.append(item('Couleur de la ligne',
      rails.length ? el('span', { class: 'vt-pair' }, ...rails.slice(0, 4).map((r) => line(6, r.color)), 'train, métro, tram') : '',
      data.routes.some((r) => r.mode === 'bus') ? el('span', { class: 'vt-pair' }, line(6, 'var(--muted)'), f ? 'bus, total par rue' : 'bus') : ''));
    if (f) strip.append(hours(f));
    strip.append(item('Vue',
      el('button', { class: 'chip', onclick: () => layer?.district() }, 'Quartier'),
      el('button', { class: 'chip', onclick: () => layer?.parcel() }, 'Parcelle')),
      el('p', { class: 'vt-note' }, `Les mâts ont tous la même hauteur : ils portent le nom et ne mesurent rien. Le métro et les trains souterrains sont posés sur le sol, sans leur profondeur.${data.feet.state === 'ok' ? ' Tirets : 5 et 10 min à pied.' : ''}`));
  }

  /** Twenty-four bars that are also the slider's scale. */
  function hours(f: Frequency): HTMLElement {
    const sums = HOURS.map((h) => data!.stops.reduce((s, x) => s + (vehicles(x, f, h) ?? 0), 0));
    const most = Math.max(...sums, 1);
    const bars = sums.map((n) => el('i', { style: `height:${Math.round((n / most) * 22)}px` }));
    const text = el('span', { class: 'mono' });
    const range = el('input', { type: 'range', min: HOURS[0], max: HOURS[HOURS.length - 1], step: 1, value: hour ?? 8, 'aria-label': 'Heure de la journée', oninput: () => set(Number(range.value)) });
    const mean = el('button', { class: 'chip', onclick: () => { range.value = '8'; set(null); } }, 'Moyenne');
    let wait = 0;
    const mark = () => {
      const i = hour === null ? -1 : HOURS.indexOf(hour);
      bars.forEach((b, k) => b.classList.toggle('on', hour === null ? HOURS[k] >= 7 && HOURS[k] < 19 : k === i));
      text.textContent = ` · ${hour === null ? 'moyenne de 7 h à 19 h' : hourText(hour)}`;
      range.setAttribute('aria-valuetext', hour === null ? 'Moyenne de 7 h à 19 h' : `${hourText(hour)} : ${passagesText(sums[i])} aux arrêts du quartier`);
      mean.classList.toggle('on', hour === null);
      mean.setAttribute('aria-pressed', String(hour === null));
    };
    const set = (h: number | null) => {
      hour = h;
      mark();
      cancelAnimationFrame(wait);
      wait = requestAnimationFrame(() => {
        applyRates();
        drawBody();
      });
    };
    mark();
    return el('div', { class: 'vt-item' }, el('span', { class: 'vt-label' }, 'En semaine', text),
      el('div', { class: 'vt-row' }, el('div', { class: 'vt-hours' }, el('div', { class: 'vt-bars', 'aria-hidden': 'true' }, ...bars), range), mean));
  }

  // --- figures and lists in the panel ----------------------------------------
  const open = { lines: true, stations: true, buses: false, stops: false, notes: false };
  function fold(id: keyof typeof open, title: string, n: number | string, ...rows: (Node | string)[]): HTMLElement {
    return el('details', { class: 'rule', open: open[id], ontoggle: (e) => { open[id] = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, title), el('span', { class: 'rstatus' }, String(n))), el('div', { class: `vt-list${id === 'buses' && !freq() ? ' tight' : ''}` }, ...rows));
  }
  const same = (a: Target, b: Target) => !!a && !!b && ('stop' in a ? 'stop' in b && a.stop === b.stop : 'route' in b && a.route === b.route);
  /** A row points at its stop or line in the view: on hover, on focus, and for good on click. */
  function row(t: NonNullable<Target>, left: (Node | string)[], right: string): HTMLElement {
    const b = el('button', { class: 'vt-entry', type: 'button', 'aria-pressed': String(same(pinned, t)), 'data-key': 'stop' in t ? `${t.stop.mode} ${t.stop.name} ${t.stop.at.join()}` : t.route.key,
      onclick: () => {
        pinned = same(pinned, t) ? null : t;
        body.querySelectorAll('.vt-entry[aria-pressed="true"]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', String(pinned !== null));
        layer?.setTarget(pinned);
      },
      onfocus: () => layer?.setTarget(t), onblur: () => layer?.setTarget(pinned),
      onpointerenter: () => layer?.setTarget(t), onpointerleave: () => layer?.setTarget(pinned),
    }, el('span', { class: 'vt-left' }, ...left), el('span', { class: 'mono' }, right));
    return b;
  }

  function drawBody(): void {
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.vt-entry')?.dataset.key;
    clear(body);
    if (!data) return;
    const d = data;
    const f = freq();
    const said = [f ? null : d.freq, d.feet.state === 'ok' ? null : d.feet].filter((x) => x !== null) as { state: string; text: string }[];
    for (const x of said) body.append(el('p', { class: x.state === 'failed' ? 'missing' : 'srcline' }, x.text));
    if (said.some((x) => x.state === 'failed') || blocksNote) {
      if (blocksNote) body.append(el('p', { class: 'missing' }, blocksNote));
      body.append(el('button', { class: 'btn', onclick: () => { stop(); start(); } }, 'Réessayer'));
    }
    if (!d.stops.length) body.append(el('p', { class: 'muted' }, `La source n’indique aucun arrêt à moins de ${REACH} m.`));

    const fact = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
    const stations = d.stops.filter((s) => s.mode !== 'bus');
    const buses = d.stops.filter((s) => s.mode === 'bus');
    const rails = d.routes.filter((r) => r.mode !== 'bus' && r.stops);
    const lines = d.routes.filter((r) => r.mode === 'bus' && r.stops && !r.night);
    const nights = d.routes.filter((r) => r.night);
    if (d.stops.length) {
      body.append(fact('Gares et stations', String(stations.length)), fact('Arrêts de bus', String(buses.length)),
        fact('Lignes, sans les bus de nuit', String(rails.length + lines.length)));
      const top = f && [...d.stops].map((s) => ({ s, n: vehicles(s, f, null) ?? 0 })).sort((a, b) => b.n - a.n)[0];
      if (top) body.append(el('p', { class: 'srcline' }, `Le plus desservi : ${top.s.name} (${noun(top.s.mode).toLowerCase()}), ${passagesText(top.n)} par jour de semaine, tous sens.`));
    }
    const lineRow = (r: Route) => row({ route: r }, [badge(r), r.mode === 'bus' ? '' : SHORT[r.mode]], f ? every(rate(r, f, hour), hour) : '');
    const walk = (s: Stop): string => {
      if (d.feet.state !== 'ok') return `à ${Math.round(Math.hypot(...s.at) / 10) * 10} m`;
      const i = bandOf(d.feet.value, s.doors);
      return i < 0 ? `plus de ${MINUTES[MINUTES.length - 1]} min` : `moins de ${MINUTES[i]} min`;
    };
    const stopRow = (s: Stop) => row({ stop: s }, [el('span', {}, s.name, el('small', {}, `${s.mode === 'bus' ? '' : `${SHORT[s.mode]} `}${lineNames(d.net, s.lines).join(', ') || 'ligne non renseignée'} · ${walk(s)}${d.feet.state === 'ok' ? ' à pied' : ' à vol d’oiseau'}`))],
      f ? (() => { const n = vehicles(s, f, hour); return n === null ? 'non renseigné' : count(n); })() : '');
    const near = (a: Stop, b: Stop) => Math.hypot(...a.at) - Math.hypot(...b.at);
    const unit = hour === null ? 'passages par jour' : `passages de ${hourText(hour)}`;
    if (rails.length) body.append(fold('lines', 'Train, métro, tram', rails.length, ...rails.map(lineRow)));
    if (stations.length) body.append(fold('stations', 'Gares et stations', stations.length, f ? el('p', { class: 'srcline' }, `${unit}, tous sens`) : '', ...stations.sort(near).map(stopRow)));
    if (lines.length) body.append(fold('buses', 'Lignes de bus', lines.length, ...lines.map(lineRow)));
    if (buses.length) body.append(fold('stops', 'Arrêts de bus', buses.length, f ? el('p', { class: 'srcline' }, `${unit}, tous sens`) : '', ...buses.sort(near).map(stopRow)));

    const passing = d.routes.filter((r) => !r.stops);
    const notes = [
      ...(f ? [
        `Largeur : véhicules par heure dans un sens, à l’arrêt le mieux servi du secteur${hour === null ? ', en moyenne de 7 h à 19 h' : ''}. Un nombre de véhicules, pas de places : un métro emporte bien plus de monde qu’un bus.`,
        `Semaine moyenne hors vacances scolaires${f.service.year ? `, année ${f.service.year}` : ', année non précisée'}. Une ligne créée ou modifiée depuis n’y est pas à jour.`,
      ] : []),
      ...(nights.length ? [`Bus de nuit, tracés non dessinés : ${nights.map((r) => r.name).join(', ')}.`] : []),
      ...(passing.length ? [`Passe sans arrêt à moins de ${REACH} m : ${MODES.flatMap((m) => passing.filter((r) => r.mode === m).map((r) => `${m === 'fer' ? 'train' : SHORT[m].toLowerCase()} ${r.name}`)).join(', ')}.`] : []),
      ...d.net.notes,
      'Tracés souterrains approchés, posés sur le sol : leur profondeur n’est pas dans les données. Un tracé plus pâle passe derrière un bâtiment.',
      `Au-delà de 200 m : blocs de la BD TOPO, sans ombres${d.ground ? '' : ', sur un sol plat (terrain non récupéré)'}.`,
      ...(d.feet.state === 'ok' ? ['Tirets : 5 et 10 min à pied par les rues, à 4 km/h, sans la pente ni les feux (IGN, BD TOPO).'] : []),
    ];
    const source = d.net.from === 'idfm' ? 'Île-de-France Mobilités (Licence Ouverte 2.0 et ODbL)' : '© contributeurs d’OpenStreetMap (ODbL)';
    body.append(fold('notes', 'À savoir', '', ...notes.map((n) => el('p', { class: 'srcline' }, n))),
      el('p', { class: 'srcline' }, `Sources : ${source}${f?.service.year ? `, offre ${f.service.year}` : ''} ; bâtiments, terrain et marche : IGN (Licence Ouverte 2.0).`));
    if (focused) [...body.querySelectorAll<HTMLElement>('.vt-entry')].find((x) => x.dataset.key === focused)?.focus({ preventScroll: true });
  }

  // --- on and off ------------------------------------------------------------
  /** `quiet`: asked from another part of the panel, which must stay under the eyes. */
  function toggle(quiet = false): void {
    on = !on;
    button.title = on ? 'Masquer les transports' : 'Afficher les transports dans la 3D';
    button.setAttribute('aria-pressed', String(on));
    root.hidden = !on;
    // Messages and lists are in the panel, below the project's own figures.
    if (on) {
      if (!quiet) root.scrollIntoView({ block: 'start' });
      o.wide();
      start();
    }
    else stop();
    changed();
  }

  function start(): void {
    const mine = ++run;
    const gone = () => closed || mine !== run;
    status.className = 'srcline vt-status';
    status.textContent = 'Chargement des arrêts, des lignes et du quartier…';
    far ??= { ground: farGround(o.frame), blocks: null };
    const ground = far.ground;
    void (async () => {
      const net = await part(loadNetwork(o.frame), 'Transports : non récupérés');
      if (gone()) return;
      if (net.state !== 'ok') {
        status.className = `${net.state === 'failed' ? 'missing' : 'srcline'} vt-status`;
        status.textContent = net.text;
        body.replaceChildren(el('button', { class: 'btn', onclick: () => { stop(); start(); } }, 'Réessayer'));
        return;
      }
      const [f, feet, g] = await Promise.all([
        net.value.stops.length ? part(loadFrequency(o.frame, net.value), 'Fréquence : non récupérée') : Promise.resolve<Part<Frequency>>({ state: 'none', text: '' }),
        part(loadFeet(o.frame), 'Temps à pied : non récupérés'),
        ground,
      ]);
      if (gone()) return;
      if (!g && far) far = null; // asked again next time
      data = { net: net.value, routes: routesOf(net.value), stops: stopsIn(net.value), freq: f, feet, ground: g };
      layer = createTransitScene(o.stage, g, () => site?.ground ?? null, { ...data, feet: feet.state === 'ok' ? feet.value : null }, hover);
      layer.setHole(hole);
      layer.setUnder(beneath);
      applyRates();
      status.textContent = '';
      strip.hidden = false;
      drawKey();
      drawBody();
      // With a theme on, one is already looking at something.
      if (!beneath) layer.district();
      await district(mine, g);
    })();
  }

  /** The buildings come last: the lines can be read without them. They wait for the workshop's own ones, not to be drawn twice. */
  async function district(mine: number, g: Ground | null): Promise<void> {
    if (!site) return;
    status.textContent = 'Bâtiments du quartier en cours de chargement…';
    // `far` is null when the terrain was not received: nothing is kept then, and the next opening asks again.
    const mineFar = far ?? { ground: Promise.resolve(g), blocks: null };
    mineFar.blocks ??= farBlocks(o.frame, g);
    const got = await part(mineFar.blocks, 'Bâtiments au-delà de 200 m : non récupérés');
    if (got.state !== 'ok') mineFar.blocks = null;
    if (closed || mine !== run || !layer) return;
    status.textContent = '';
    blocksNote = got.state === 'ok' ? '' : got.text;
    if (got.state === 'ok') layer.setBlocks(got.value, new Set(site!.neighbours.flatMap((b) => (b.id ? [b.id] : []))));
    else drawBody();
  }

  function stop(): void {
    run++;
    layer?.dispose();
    layer = null;
    data = null;
    pinned = null;
    blocksNote = '';
    tip.hidden = true;
    strip.hidden = true;
    clear(strip);
    clear(body);
    status.className = 'srcline vt-status';
    status.textContent = '';
  }

  return {
    root,
    /** For the bar at the top: at the foot of the panel nobody would find it. */
    button,
    /** The workshop's own surroundings have arrived, or its zero altitude has changed. */
    setSite(s: Site3D): void {
      site = s;
      if (!layer || !data) return;
      layer.place();
      applyRates();
      void district(run, data.ground);
    },
    /** Shown or not, chosen from elsewhere: a theme of the model keeps the lines as light context. */
    set(want: boolean): void { if (want !== on) toggle(true); },
    /** Told each time the lines go on or off. */
    onChange(f: () => void): void { changed = f; },
    get on() { return on; },
    /** Half side (m) of the middle square whose ground and buildings a theme draws. */
    setHole(half: number): void { hole = half; layer?.setHole(half); },
    /** A theme colours the model, or leaves it. */
    setBeneath(v: boolean): void {
      if (v === beneath) return;
      beneath = v;
      strip.classList.toggle('one', v);
      layer?.setUnder(v);
      drawKey();
    },
    /** What an exported picture must say of the lines; null when they are not shown. */
    key(): { lines: { name: string; color: string }[]; buses: boolean; labels: ReturnType<ReturnType<typeof createTransitScene>['labels']>; text: string } | null {
      if (!on || !data || !layer) return null;
      const f = freq();
      return {
        lines: beneath ? [
          ...(data.routes.some((r) => r.mode !== 'bus') ? [{ name: `Train, métro, tram : ${[...new Set(data.routes.filter((r) => r.mode !== 'bus' && (r.stops || !f)).map((r) => r.name))].join(', ')}`, color: OVER_THEME.rail }] : []),
          ...(data.routes.some((r) => r.mode === 'bus') ? [{ name: 'Bus, total par rue', color: OVER_THEME.bus }] : []),
        ] : data.routes.filter((r) => r.mode !== 'bus' && (r.stops || !f)).map((r) => ({ name: `${SHORT[r.mode]} ${r.name}`, color: r.color })),
        buses: data.routes.some((r) => r.mode === 'bus'), labels: layer.labels(),
        text: `${f ? `Largeur des rubans : véhicules par heure dans un sens, ${hour === null ? 'moyenne de 7 h à 19 h' : hourText(hour)}, en semaine` : 'Largeur des rubans fixe : fréquence inconnue ici'}. Tracés posés sur le sol, métro compris. ${data.net.from === 'idfm' ? 'Île-de-France Mobilités (Licence Ouverte 2.0 et ODbL)' : '© contributeurs d’OpenStreetMap (ODbL)'}${f?.service.year ? `, offre ${f.service.year}` : ''}.`,
      };
    },
    /** For browser tests. */
    state: () => ({ on, hour, data, layer }),
    dispose(): void {
      closed = true;
      stop();
      far = null;
      tip.remove();
      strip.remove();
    },
  };
}
