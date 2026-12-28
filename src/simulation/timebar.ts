/** The one date and hour of the workshop: a bar with its slider, landmarks of the year, and a player. */

import { el } from '../ui/dom';
import { addDays, clock, clocksChange, daySun, dayText, offsetOf, type DaySun } from './days';

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
/** Legal minutes a second for a day; days a second for a year. */
const SPEEDS = [['1', 'Lent', 30, 6], ['2', 'Normal', 90, 15], ['3', 'Rapide', 240, 45]] as const;

export interface TimeBar {
  root: HTMLElement;
  readonly day: string;
  readonly minutes: number;
  readonly playing: boolean;
  /** From outside: does not call `onTime`. */
  set(day: string, minutes: number): void;
  /** Real days worth looking at, once the weather is known. */
  landmarks(list: { name: string; day: string }[]): void;
  stop(): void;
  dispose(): void;
}

export function createTimeBar(o: { lon: number; lat: number; day: string; minutes: number; onTime: (day: string, minutes: number, playing: boolean) => void }): TimeBar {
  let { day, minutes } = o;
  let sun: DaySun = daySun(day, o.lon, o.lat);
  let frame = 0;
  let extra: { name: string; day: string }[] = [];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const date = el('input', { id: 'sm-day', class: 'inp mono', type: 'date', value: day, 'aria-label': 'Date', onchange: () => { if (date.value) go(date.value, minutes); } });
  const range = el('input', { id: 'sm-hour', type: 'range', min: 0, max: 1430, step: 10, value: minutes, 'aria-label': 'Heure légale', oninput: () => { stop(); go(day, Number(range.value)); } });
  const hour = el('output', { class: 'mono sm-hour', for: 'sm-hour' });
  const light = el('i', { class: 'sm-light', 'aria-hidden': 'true' });
  const ends = el('div', { class: 'sm-ends mono', 'aria-hidden': 'true' });
  const play = el('button', { class: 'btn sm-play', type: 'button', onclick: () => (frame ? stop() : start()) });
  const what = el('select', { class: 'inp', 'aria-label': 'Ce qui défile', onchange: () => { if (frame) { stop(); start(); } } },
    el('option', { value: 'jour' }, 'la journée'), el('option', { value: 'annee' }, 'l’année, à cette heure'));
  const speed = el('select', { class: 'inp', 'aria-label': 'Vitesse' }, ...SPEEDS.map(([v, name]) => el('option', { value: v }, name)));
  speed.value = '2';
  const marks = el('select', { class: 'inp sm-marks', 'aria-label': 'Dates repères', onchange: () => { if (marks.value) { stop(); go(marks.value, minutes); } } });
  const root = el('div', { class: 'sm-bar', role: 'group', 'aria-label': 'Date et heure' },
    play, el('span', { class: 'sm-what' }, what, speed), date, marks,
    el('div', { class: 'sm-slide' }, el('div', { class: 'sm-track' }, light, range), ends), hour);

  function fillMarks(): void {
    const y = day.slice(0, 4);
    const list = [['21 mars, équinoxe', `${y}-03-21`], ['21 juin, solstice d’été', `${y}-06-21`], ['23 septembre, équinoxe', `${y}-09-23`], ['21 décembre, solstice d’hiver', `${y}-12-21`]];
    marks.replaceChildren(el('option', { value: '' }, 'Dates repères'), ...list.map(([t, v]) => el('option', { value: v }, t)),
      ...(extra.length ? [el('optgroup', { label: 'Jours réels' }, ...extra.map((x) => el('option', { value: x.day }, `${x.name}, ${dayText(x.day)}`)))] : []));
    marks.value = [...list.map((x) => x[1]), ...extra.map((x) => x.day)].includes(day) ? day : '';
  }

  function draw(): void {
    if (date.value !== day) date.value = day;
    range.value = String(minutes);
    hour.textContent = clock(minutes);
    const up = sun.rise !== null && sun.set !== null && minutes > sun.rise && minutes < sun.set;
    const s = sun.steps.reduce<DaySun['steps'][number] | null>((a, b) => (!a || Math.abs(b.min - minutes) < Math.abs(a.min - minutes) ? b : a), null);
    range.setAttribute('aria-valuetext', `${clock(minutes)}, ${up && s ? `soleil à ${Math.round(s.alt)} degrés de hauteur` : 'nuit'}`);
  }
  function drawDay(): void {
    const at = (m: number) => `${(m / 1430) * 100}%`;
    if (sun.rise !== null && sun.set !== null) {
      light.hidden = false;
      light.style.left = at(sun.rise);
      light.style.width = `${((Math.min(1430, sun.set) - sun.rise) / 1430) * 100}%`;
    } else light.hidden = !sun.steps.length;
    ends.replaceChildren(
      ...(sun.rise === null || sun.set === null ? [] : [
        el('span', { style: `left:${at(sun.rise)}` }, clock(sun.rise)), el('span', { style: `left:${at(sun.noon.min)}` }, `${clock(sun.noon.min)} · ${Math.round(sun.noon.alt)}°`), el('span', { style: `left:${at(sun.set)}` }, clock(sun.set))]));
    root.title = `Heure légale de Paris, UTC+${offsetOf(day)}${clocksChange(day) ? '. L’heure change ce jour-là' : ''}. Lever, point le plus haut et coucher du soleil sous la réglette.`;
    fillMarks();
  }
  function put(d: string, m: number): void {
    const other = d !== day;
    day = d;
    minutes = Math.round(m);
    if (other) { sun = daySun(day, o.lon, o.lat); drawDay(); }
    draw();
  }
  function go(d: string, m: number): void {
    put(d, m);
    o.onTime(day, minutes, !!frame);
  }

  // --- player ----------------------------------------------------------------
  function start(): void {
    const year = what.value === 'annee';
    let last = performance.now();
    let carry = 0;
    const [from, to] = [sun.rise ?? 0, sun.set ?? 1430];
    if (!year && (minutes < from || minutes >= to)) go(day, from);
    const tick = (now: number) => {
      const [, , perDay, perYear] = SPEEDS.find((s) => s[0] === speed.value)!;
      carry += ((now - last) / 1000) * (year ? perYear : perDay);
      last = now;
      // Asked to move less: whole hours or whole months, one after the other, no gliding.
      const step = calm.matches ? (year ? 30 : 60) : (year ? 1 : 2);
      const wait = calm.matches ? 1.2 * (year ? perYear : perDay) : 0;
      frame = requestAnimationFrame(tick);
      if (calm.matches ? carry < wait : carry < step) return;
      const n = calm.matches ? step : Math.floor(carry / step) * step;
      carry = calm.matches ? 0 : carry - n;
      if (year) return go(addDays(day, n), minutes);
      // The night is skipped: the day starts again at sunrise.
      const next = minutes + n;
      go(day, next >= to ? from : next);
    };
    frame = requestAnimationFrame(tick);
    icon();
  }
  function stop(): void {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    icon();
    o.onTime(day, minutes, false);
  }
  function icon(): void {
    play.innerHTML = frame ? PAUSE : PLAY;
    play.append(frame ? 'Pause' : 'Faire défiler');
    play.setAttribute('aria-pressed', String(!!frame));
  }
  icon();
  drawDay();
  draw();
  return {
    root,
    get day() { return day; },
    get minutes() { return minutes; },
    get playing() { return !!frame; },
    set: put,
    landmarks(list) { extra = list; fillMarks(); },
    stop,
    dispose() { cancelAnimationFrame(frame); frame = 0; root.remove(); },
  };
}
