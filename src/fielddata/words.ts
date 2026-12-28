/** Interviews as text: subtitles read with their hours, and the places named in them, proposed and never placed alone. Pure. */

import { plain } from './track';

export interface Said { /** Seconds from the start. */ t: number; text: string }
const clock = (s: string): number => { const m = /(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/.exec(s); return m ? +(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3] : 0; };

/** SRT and VTT. */
export function readSubtitles(text: string): Said[] {
  return text.replace(/\r/g, '').split(/\n{2,}/).flatMap((b) => {
    const lines = b.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    const said = i < 0 ? '' : plain(lines.slice(i + 1).join(' '), 2000);
    return said ? [{ t: clock(lines[i].split('-->')[0]), text: said }] : [];
  }).slice(0, 5000);
}
export const sayClock = (t: number): string => `${t >= 3600 ? `${Math.floor(t / 3600)}:` : ''}${String(Math.floor(t / 60) % 60).padStart(t >= 3600 ? 2 : 1, '0')}:${String(Math.floor(t) % 60).padStart(2, '0')}`;

const WAY = 'rue|avenue|boulevard|bd|place|square|quai|impasse|passage|allée|allées|cours|chemin|pont|parc|jardin|rond-point|villa|cité|sentier|esplanade|parvis|station|métro|gare|marché|église|école|collège|lycée|gymnase|bibliothèque|médiathèque|théâtre|hôpital';
const SMALL = 'de la|de l[’\']|du|des|de|d[’\']|la|le|les|l[’\']|aux?|à la|à l[’\']|et|en|sur';
const WORD = '[A-ZÀ-ÖØ-Þ][\\p{L}\\d’\'-]*';
const PLACE = new RegExp(`(?:(\\d{1,4})\\s*(bis|ter)?,?\\s+)?(?<![\\p{L}-])(${WAY})\\s+((?:(?:${SMALL})\\s*)*${WORD}(?:\\s+(?:(?:${SMALL})\\s*)*${WORD}){0,4})`, 'giu');
export interface Named { words: string; /** Where it stands in the text. */ at: number; /** With a number: one door, not a whole street. */ exact: boolean }
/** Street and place names written in the text. Found here, on this computer; nothing is sent. */
export function placesIn(text: string): Named[] {
  const out = new Map<string, Named>();
  for (const m of text.matchAll(PLACE)) {
    // The flag that lets « Rue » and « rue » through also lets small words begin a name: it must start with a capital.
    const kept = m[4].split(/\s+/);
    while (kept.length && !/^(?:[dl][’'])?[A-ZÀ-ÖØ-Þ\d]/.test(kept[kept.length - 1])) kept.pop();
    if (!kept.some((w) => /^(?:[dl][’'])?[A-ZÀ-ÖØ-Þ]/.test(w))) continue;
    const words = `${m[1] ? `${m[1]}${m[2] ? ` ${m[2]}` : ''} ` : ''}${m[3]} ${kept.join(' ')}`.replace(/\s+/g, ' ').replace(/[.,;:]$/, '');
    const key = words.toLowerCase();
    if (!out.has(key)) out.set(key, { words, at: m.index, exact: !!m[1] });
    if (out.size >= 40) break;
  }
  return [...out.values()];
}
/** The sentence around a place. */
export function around(text: string, at: number, most = 240): string {
  const from = Math.max(text.lastIndexOf('.', at - 1), text.lastIndexOf('\n', at - 1), text.lastIndexOf('?', at - 1), text.lastIndexOf('!', at - 1)) + 1;
  const ends = ['.', '\n', '?', '!'].map((c) => text.indexOf(c, at)).filter((i) => i >= 0);
  const said = text.slice(from, ends.length ? Math.min(...ends) + 1 : undefined).trim();
  return said.length > most ? `${said.slice(0, most)}…` : said;
}
