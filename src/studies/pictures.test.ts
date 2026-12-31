import { describe, expect, it } from 'vitest';
import type { Pt } from '../volume/frame';
import { oneBlock, type Project } from '../volume/model';
import type { Solid } from '../volume/shade';
import { EYE, eyeFrom, eyePart, firstEye, lookOf, under } from './eye';
import { frameOf, PICTURE, planPictures, sectionPictures, type Around, type Shown } from './pictures';

const box = (x: number, y: number, w: number, d = w): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const parcel = [box(-10, -8, 20, 16)];
const wall = (ring: Pt[], top: number): Solid => ({ rings: [ring], base: 0, top, box: [ring[0][0], ring[0][1], ring[2][0], ring[2][1]] }) as Solid;
const site: Around = { parcel, solids: [wall(box(30, -5, 12), 15)], decor: null, ground: null, sun: [0.3, -0.6, 0.74], winter: false, models: [] };
const shown = (levels: number, w = 10): Shown => ({ project: { blocks: oneBlock(box(-5, -5, w), levels, 3), baseZ: 0, testRule: false, testSides: [] } as Project, finished: null, trees: [] });
/** Heights of the drawn volume and of the ground line, in the picture. */
const own = (svg: string): number[] => [...svg.matchAll(/<path d="([^"]+)"[^>]*fill="#dfe8f0"/g)].flatMap((m) => [...m[1].matchAll(/[ V](-?[\d.]+)(?=[HVLZ]|$)/g)].map((x) => Number(x[1])));

describe('pictures of « Études »', () => {
  it('one frame for all, with the shape of a card and the whole parcel in it', () => {
    const f = frameOf(parcel);
    expect(f.w / f.h).toBeCloseTo(PICTURE.w / PICTURE.h, 6);
    expect(f.w).toBeGreaterThanOrEqual(96);
    expect([f.x + f.w / 2, f.y + f.h / 2]).toEqual([0, 0]);
  });
  it('the plan of each is its own, on the same site', () => {
    const draw = planPictures(site, frameOf(parcel));
    const [a, b, again] = [draw(shown(2)), draw(shown(12)), draw(shown(2))];
    expect(a).toBe(again);
    expect(a).not.toBe(b); // the shadow is longer
    expect(a).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('sections share scale and level: the ground does not move when a tower is on the wall', () => {
    const cut = { a: [-50, 0] as Pt, b: [50, 0] as Pt };
    const [low, tower] = [shown(2), shown(14)];
    const s = sectionPictures(site, cut, [low, tower]);
    const [a, b] = [own(s.draw(low)), own(s.draw(tower))];
    const alone = own(sectionPictures(site, cut, [low]).draw(low));
    expect(a.length && b.length).toBeTruthy();
    expect(Math.max(...a)).toBeCloseTo(Math.max(...b), 1);
    expect(Math.max(...alone)).not.toBeCloseTo(Math.max(...a), 0); // it would, drawn by itself
    // Twelve storeys of 3 m between their tops, at the scale that is said.
    expect((Math.min(...a) - Math.min(...b)) / s.mm).toBeCloseTo(36, 0);
    expect(s.draw(tower)).not.toMatch(/NaN|<text/);
  });
});

describe('the pedestrian', () => {
  const street: Pt[] = [[-100, -20], [100, -20]];
  it('stands in the street, not in a building, and sees the parcel', () => {
    const free = firstEye([0, 0], [street], []).at;
    expect([Math.abs(free[0]), free[1]]).toEqual([40, -20]); // either way along the street
    const blocked = [box(20, -25, 30, 10)];
    const e = firstEye([0, 0], [street], blocked);
    expect(e.at[1]).toBe(-20);
    expect(under(e.at, blocked)).toBe(false);
    expect(e.at[0]).toBeLessThan(0);
  });
  it('steps back from the parcel, where a façade would fill the picture', () => {
    const e = firstEye([0, 0], [[[-12, -12], [12, -12]]], [], parcel);
    expect(Math.min(...parcel[0].map((p) => Math.hypot(p[0] - e.at[0], p[1] - e.at[1])))).toBeGreaterThanOrEqual(10);
  });
  it('goes to another street when the nearest is too short or too close, and keeps trees out of the way', () => {
    const big = [box(-20, -20, 40)];
    const e = firstEye([0, 0], [[[-22, -22], [22, -22]], [[60, -80], [60, 80]]], [], big);
    expect(e.at[0]).toBe(60);
    const free = firstEye([0, 0], [street], [], parcel).at;
    const trunk: Pt = [free[0] * 0.9, free[1] * 0.9];
    expect(firstEye([0, 0], [street], [], parcel, [trunk]).at).not.toEqual(free);
  });
  it('stays in an ordinary street, and sees the front between two neighbours', () => {
    // Continuous fronts on both sides of a 12 m street; the plot is 25 m deep.
    for (const w of [12, 20, 30]) {
      const land = [box(-w / 2, 0, w, 25)];
      const row = [box(-100, 0, 100 - w / 2, 12), box(w / 2, 0, 100 - w / 2, 12), box(-100, -24, 200, 12)];
      const e = firstEye([0, 12.5], [[[-100, -6], [100, -6]]], row, land);
      expect(e.at[1]).toBe(-6);
      for (let t = 0; t < 1; t += 0.02) expect(under([e.at[0] * (1 - t), -6 * (1 - t) - 0.1 * t], row)).toBe(false);
    }
  });
  it('sees the whole of the tallest, with one width of view for all, or says which top is out', () => {
    const eye = { at: [0, -40] as Pt, to: [0, 0] as Pt };
    const of = (id: number, levels: number) => ({ id, z: 0, blocks: oneBlock(box(-5, -5, 10), levels, 3) });
    const low = lookOf(eye, EYE, [of(1, 3)]);
    const high = lookOf(eye, EYE, [of(1, 3), of(2, 11)]);
    expect(high.half).toBeGreaterThan(low.half);
    expect([low.over, high.over]).toEqual([[], []]);
    expect(lookOf(eye, EYE, [of(1, 3), of(2, 40)]).over).toEqual([2]);
    expect(lookOf(eye, EYE, []).half).toBe(low.half);
  });
  it('is found at once in a dense city', () => {
    const walls = Array.from({ length: 900 }, (_, i) => box(-180 + (i % 30) * 12, -180 + Math.floor(i / 30) * 12, 9)).filter((r) => !under([0, 0], [r]));
    const streets: Pt[][] = Array.from({ length: 30 }, (_, i) => [[-180, -181.5 + i * 12], [180, -181.5 + i * 12]]);
    const t = performance.now();
    firstEye([0, 0], streets, walls, [box(-9, -9, 18)]);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('without any street, stands in the open all the same', () => {
    const around = [box(-40, -40, 80, 38)];
    expect(under(firstEye([0, 0], [], around).at, around)).toBe(false);
  });
  it('a press looks at the parcel, a slide looks where it goes', () => {
    expect(eyeFrom([10, 0], [10.5, 0], [0, 0]).to).toEqual([0, 0]);
    expect(eyeFrom([10, 0], [30, 0], [0, 0]).to).toEqual([30, 0]);
    expect(eyePart.read(eyeFrom([0, 0], [0, 0], [0, 0]))).not.toBeNull();
  });
  it('is read from a file only when it makes sense', () => {
    const e = { at: [1, 2], to: [10, 2] };
    expect(eyePart.read({ ...e, more: 1 })).toEqual(e);
    for (const x of [null, {}, { at: [1, 2], to: [1, 2] }, { at: [1, 'a'], to: [3, 9] }, { at: [900, 0], to: [0, 0] }]) expect(eyePart.read(x)).toBeNull();
  });
});
