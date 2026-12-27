/** How often vehicles run, from Île-de-France Mobilités' count of trips on an average week outside school holidays. */

import { chunks, idfmAbout, idfmGroups, quoted, type Row } from './http';
import type { Network, Stop } from './network';

export const SET = 'offre_hebdomadaire_moyenne_hors_vacances';
const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'];
/** Daytime over which a wait is averaged: from 7:00 to 18:59. */
const FROM = 7;
const HOURS = 12;

export interface Service {
  year: string | null;
  /** Vehicles on an average weekday, both directions, by zone. Absent: not in the source. */
  day: Record<string, number>;
  sunday: Record<string, number>;
  /** Minutes between two vehicles in one direction, by line, at the best served stop loaded. */
  wait: Record<string, number>;
}

const num = (v: unknown): number => {
  if (v === null || v === undefined) return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error('Île-de-France Mobilités : nombre de passages illisible');
  return n;
};
export const week = (r: Row): number => DAYS.reduce((s, d) => s + num(r[d]), 0) / DAYS.length;
// Some identifiers come out as "478855.0".
export const id = (v: unknown): string => String(v ?? '').replace(/\.0$/, '');

/** `all`: whole day, stops of the map; `daytime`: 7:00 to 19:00, whole lines. One row per stop point and line. */
export function readService(all: Row[], daytime: Row[], year: string | null): Service {
  const out: Service = { year, day: {}, sunday: {}, wait: {} };
  for (const r of all) {
    const z = id(r.id_zone_arret);
    out.day[z] = (out.day[z] ?? 0) + week(r);
    out.sunday[z] = (out.sunday[z] ?? 0) + num(r.dimanche);
  }
  const byLine = new Map<string, Row[]>();
  for (const r of daytime) {
    const l = id(r.id_ligne_commerciale);
    byLine.set(l, [...(byLine.get(l) ?? []), r]);
  }
  for (const [l, rows] of byLine) {
    const usual = rows.map(week).sort((a, b) => a - b)[Math.floor((rows.length - 1) * 0.75)];
    let most = 0;
    for (const r of rows) {
      if (!(id(r.id_zone_arret) in out.day)) continue;
      const n = week(r);
      // A train stop holds both directions. Any other stop point is one platform, so one direction,
      // except at a terminus, where arrivals and departures are both counted (bus 74 at Châtelet: 163 against 83 elsewhere).
      most = Math.max(most, Number(r.code_mode_ligne) === 2 || n > 1.6 * usual ? n / 2 : n);
    }
    if (most > 0) out.wait[l] = (HOURS * 60) / most;
  }
  return out;
}

export async function loadService(net: Network): Promise<Service> {
  const zones = [...new Set(net.stops.flatMap((s) => s.zones))];
  const select = [...DAYS, 'dimanche'].map((d) => `sum(nb_courses_${d}) as ${d}`).join(',');
  const group = 'id_arret,id_zone_arret,id_ligne_commerciale,code_mode_ligne';
  // By zone and not by position: trains and some bus stations have no position in this set.
  const ask = async (field: string, ids: string[], size: number, more = '') => (await Promise.all(chunks(ids, size).map((c) => idfmGroups(SET, `${field} in (${quoted(c)})${more}`, select, group)))).flat();
  const [all, daytime, about] = await Promise.all([
    ask('id_zone_arret', zones, 120),
    ask('id_ligne_commerciale', Object.keys(net.lines), 25, ` and tranche_horaire>=${FROM} and tranche_horaire<${FROM + HOURS}`),
    idfmAbout(SET),
  ]);
  if (zones.length && !all.length) throw new Error('Île-de-France Mobilités : aucun nombre de passages pour ces arrêts');
  return readService(all, daytime, /ann[ée]e\s+(20\d\d)/i.exec(about)?.[1] ?? null);
}

export function passages(s: Stop, of: Record<string, number>): number | null {
  const got = s.zones.filter((z) => z in of);
  return got.length ? got.reduce((a, z) => a + of[z], 0) : null;
}

const LIMITS = [50, 150, 300, 600];
export const PASSAGES = ['Moins de 50', '50 à 150', '150 à 300', '300 à 600', '600 et plus'];
/** Class of a number of vehicles a day; -1 when unknown. */
export const passageClass = (n: number | null): number => (n === null ? -1 : LIMITS.filter((l) => n >= l).length);

const WAITS = [5, 10, 20, 30];
export const WAIT_LABELS = ['≤ 5 min', '≤ 10 min', '≤ 20 min', '≤ 30 min', '> 30 min'];
/** Rounded to half a minute first: 5.02 minutes is "every 5 minutes". */
export const waitClass = (minutes: number): number => { const m = Math.round(minutes * 2) / 2; return WAITS.filter((l) => m > l).length; };
