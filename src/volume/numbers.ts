/** Numbers as people type them. The whole text must be understood, or nothing is: a figure read by half moves a wall. Pure. */

export interface Typed { v: number; /** Written with a sign: an addition or a removal. */ sign: '' | '+' | '-' }

const NUMBER = /^([-+])?\s*(\d{1,3}(?:\s\d{3})+|\d+)?(?:[.,](\d+))?$/;

/** One number, with its unit or without: « - 3 », « ,5 », « 1 000 m ». Null when anything is left over. */
export function readNumber(text: string, unit: 'm' | '°' | null = 'm'): Typed | null {
  let t = text.replace(/[−–‒]/g, '-').replace(/\s/g, ' ').trim();
  if (unit) t = t.replace(unit === 'm' ? /\s*m$/i : /\s*(?:°|deg)$/i, '');
  const got = NUMBER.exec(t);
  if (!got || (got[2] === undefined && got[3] === undefined)) return null;
  const v = Number(`${(got[2] ?? '0').replace(/ /g, '')}.${got[3] ?? '0'}`);
  return { v: got[1] === '-' && v ? -v : v, sign: (got[1] ?? '') as Typed['sign'] };
}

/** « 3 ; 1,50 »: one or two distances. */
export function readPair(text: string): Typed[] | null {
  const l = text.split(';').map((t) => readNumber(t));
  return l.length <= 2 && l.every((n) => n) ? l as Typed[] : null;
}

/** « 12,50 × 8 »: two sizes. A size has no sign. */
export function readSizes(text: string): [number, number] | null {
  const l = text.split(/[x×*;]/i).map((t) => readNumber(t));
  return l.length === 2 && l.every((n) => n && !n.sign) ? [l[0]!.v, l[1]!.v] : null;
}
