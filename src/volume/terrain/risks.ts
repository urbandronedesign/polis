/** What the maps already in Polis say of the ground at the parcel. Asked once a parcel, and only once the earth is worked. */

import type { Poly } from '../../context/geo';
import { NotCovered, type ThemeRequest } from '../../context/theme';
import type { Known, SiteRisks } from './rules';

const AROUND = 100;
let last: { id: string; got: Promise<SiteRisks> } | null = null;

export function loadRisks(id: string, at: Omit<ThemeRequest, 'view'>): Promise<SiteRisks> {
  if (last?.id === id) return last.got;
  const got = read(at);
  const mine = last = { id, got };
  // Something did not answer: « Réessayer » must ask again.
  const forget = () => { if (last === mine) last = null; };
  got.then((r) => { if (Object.values(r).some((k) => k.is === 'fail')) forget(); }, forget);
  return got;
}

/** The plan and the studies: a flood known to one of them is known; without a flood, both must have answered. */
export function both(plan: Known, study: Known): Known {
  const flood = [plan, study].filter((k) => k.is === 'zone');
  const worst = (['zone', 'fail', 'hors', 'non-couvert'] as const).find((is) => plan.is === is || study.is === is)!;
  return flood.length ? { is: 'zone', text: flood.map((k) => k.text).join('. ') } : { is: worst, text: `Plan : ${plan.text}. Études : ${study.text}` };
}

async function read(at: Omit<ThemeRequest, 'view'>): Promise<SiteRisks> {
  const [sol, eau, { pointGap, place }] = await Promise.all([
    import('../../context/themes/risques/sol'), import('../../context/themes/risques/eau'), import('../../context/themes/risques/shapes'),
  ]);
  const all = at.parcel.flatMap((p: Poly) => p.ring);
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const view = { x0: Math.min(...xs) - AROUND, y0: Math.min(...ys) - AROUND, x1: Math.max(...xs) + AROUND, y1: Math.max(...ys) + AROUND };
  const test = eau.atPlace(at.parcel);
  const ask = async <T>(map: { load(r: ThemeRequest): Promise<unknown> }, say: (d: T) => Known): Promise<Known> => {
    try { return say((await map.load({ ...at, view })) as T); } catch (e) {
      return e instanceof NotCovered ? { is: 'non-couvert', text: e.message } : { is: 'fail', text: 'source sans réponse' };
    }
  };
  const [clay, caves, plan, hazard, water] = await Promise.all([
    ask<import('../../context/themes/risques/sol').ClayData>(sol.ofGround.clay, (d) => ({
      ...sol.clayAnswer(d, test), clay: (['fort', 'moyen', 'faible'] as const).find((l) => d.zones.some((z) => z.level === l && test(z.polys))),
    })),
    ask<import('../../context/themes/risques/sol').GroundData>(sol.ofGround.ground, (d) => ({ ...sol.groundAnswer(d, test, (p) => pointGap(place(at.parcel), p)), paris: test(d.paris) })),
    ask<import('../../context/themes/risques/eau').PlanData>(eau.ofFlood.plan, (d) => eau.planAnswer(d, test, eau.fromPlace(at.parcel))),
    ask<import('../../context/themes/risques/eau').HazardData>(eau.ofFlood.hazard, (d) => eau.hazardAnswer(d, test, eau.fromPlace(at.parcel))),
    ask<import('../../context/themes/risques/eau').GroundwaterData>(eau.ofFlood.groundwater, (d) => eau.groundwaterAnswer(d, test)),
  ]);
  return { clay, caves, flood: both(plan, hazard), water };
}
