import { describe, expect, it } from 'vitest';
import { makeFrame } from '../../volume/frame';
import { readBores } from './load';

const member = (f: Record<string, string>) => `<wfs:member><ms:X>${Object.entries({ longitude: '2.379', latitude: '48.8565', reference: '01837A0125/F', nature: 'FORAGE', ...f }).map(([k, v]) => `<ms:${k}>${v}</ms:${k}>`).join('')}</ms:X></wfs:member>`;
const frame = makeFrame(2.379, 48.856);

describe('boreholes of the BRGM', () => {
  it('reads depth, water and dates, nearest first', () => {
    const got = readBores(member({ latitude: '48.857', reference: 'B/1' }) + member({ prof_atteinte: '36.43', prof_eau_sol: '4.2', date_realisation: '1964-08-01', coupe_geologique: 'Presente' }), frame);
    expect(got.map((b) => b.ref)).toEqual(['01837A0125/F', 'B/1']);
    expect(got[0]).toMatchObject({ kind: 'Forage', depth: 36.43, water: 4.2, year: '1964', waterYear: null, log: true });
    expect(Math.round(got[0].away)).toBe(56);
  });
  it('leaves an empty field unknown, never 0', () => {
    expect(readBores(member({ prof_atteinte: '', prof_eau_sol: '' }), frame)[0]).toMatchObject({ depth: null, water: null, year: null });
  });
});
