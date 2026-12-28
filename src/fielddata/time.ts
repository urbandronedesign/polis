/** Hours of the field. A time is kept as the clock on site showed it, « 2026-03-14T10:42:05 »; tracks count in world time. Pure. */

const ISO = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/;
export function goodTime(v: unknown): v is string {
  const m = typeof v === 'string' ? ISO.exec(v) : null;
  if (!m) return false;
  const [, y, mo, d, h, mi, s = '0'] = m;
  const t = new Date(Date.UTC(+y, +mo - 1, +d));
  return +y >= 1990 && +y <= 2100 && t.getUTCMonth() === +mo - 1 && t.getUTCDate() === +d && +h < 24 && +mi < 60 && +s < 60;
}
const pad = (n: number) => String(n).padStart(2, '0');
/** World time (ms) as « 2026-03-14T10:42:05 ». */
export const wall = (ms: number): string => new Date(ms).toISOString().slice(0, 19);

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** Minutes that the clocks of France are ahead at this instant. */
export function ahead(ms: number): number {
  const p = Object.fromEntries(clock.formatToParts(ms).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
}
export const toWall = (ms: number): string => wall(ms + ahead(ms) * 60000);
/** World time of a clock on site; `minutes`: its lead when the file gives it, else the one of France that day. */
export function toWorld(at: string, minutes?: number): number {
  const ms = Date.parse(`${at.length === 16 ? `${at}:00` : at}Z`);
  return minutes === undefined ? ms - ahead(ms - ahead(ms) * 60000) * 60000 : ms - minutes * 60000;
}
export const nowWall = (): string => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

export const hourOf = (t: string): number => +t.slice(11, 13) + +t.slice(14, 16) / 60;
export const dayOf = (t: string): string => t.slice(0, 10);
/** By the calendar of the weather: spring is March to May. */
export const seasonOf = (t: string): string => ['hiver', 'printemps', 'été', 'automne'][Math.floor((+t.slice(5, 7) % 12) / 3)];
export const sayTime = (t: string): string => `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} à ${+t.slice(11, 13)} h ${t.slice(14, 16)}`;
export const sayHour = (h: number): string => `${Math.floor(h)} h${h % 1 ? ` ${pad(Math.round((h % 1) * 60))}` : ''}`;
