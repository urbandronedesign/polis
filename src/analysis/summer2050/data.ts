/** The extract made by scripts/summer-2050.mjs from a file a person fetched: hot days of a climate model at two stations. Values as written in the file. */

export interface Zone { station: string; name: string; zone: string }
/**
 * Département → zone: « 75 ― Paris : H1a », « 44 ― Loire-Atlantique : H2b », annexe II (« Définition des zones géographiques ») of the
 * arrêté on the energy performance of buildings in metropolitan France (the later arrêté of 4 August 2021), read in the draft France
 * notified to the European Commission: https://technical-regulation-information-system.ec.europa.eu/lt/notification/23191/text/D/FR
 * The version in force was not opened.
 * Zone → station: table 1 of the technical note of Météo-France and ADEME (v3.0, 23 May 2025): H1a Trappes, H2b Tours.
 */
export function zoneOf(codeInsee: string): Zone | null {
  if (codeInsee.startsWith('75')) return { station: 'TRAPPES', name: 'Trappes', zone: 'H1a' };
  if (codeInsee.startsWith('44')) return { station: 'TOURS', name: 'Tours', zone: 'H2b' };
  return null;
}

/** °C, %, m/s, degrees, W/m². `at`: month, day and hour written in the file. A missing value is null. */
export interface Row { at: [number, number, number]; ta: number; rh: number | null; wind: number | null; sun: number | null; ghi: number | null; dni: number | null; dhi: number | null }
/** 24 legal hours. `day`: YYYY-MM-DD, the year only places the sun. */
export interface HotDay { day: string; max: number; min: number; hours: Row[] }
export interface Station { lat: number; lon: number; alt: number; /** Minutes from UTC to the file's clock. */ shift: number; days: HotDay[] }
export type Kind = 'type' | 'vague';
export interface Extract { kind: Kind; /** The file was recognised as the +2.7 °C one; otherwise only the person says so. */ checked: boolean; made: string; source: string; licence: string; stations: Record<string, Station> }

// Empty while nobody has made the extract: the app still builds, and says so.
const FILES = import.meta.glob<string>('./data/ete-2050-*.json', { query: '?url', import: 'default' });
let kept: Promise<Extract[]> | null = null;
/** An empty list: the extract has not been prepared. */
export function loadSummer(): Promise<Extract[]> {
  if (kept) return kept;
  const got = Promise.all(Object.values(FILES).map(async (file) => {
    const res = await fetch(await file(), { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`fichier de Polis illisible (HTTP ${res.status})`);
    return res.json() as Promise<Extract>;
  }));
  kept = got;
  got.catch(() => { kept = null; });
  return got;
}
