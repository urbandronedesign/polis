import { describe, it, expect } from 'vitest';
import { gpuFileUrl, pickNearest, type Geometry } from './apicarto';

function square(cx: number, cy: number, half = 0.0005): { geometry: Geometry; id: string } {
  return {
    id: `${cx},${cy}`,
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [cx - half, cy - half],
        [cx + half, cy - half],
        [cx + half, cy + half],
        [cx - half, cy + half],
        [cx - half, cy - half],
      ]],
    },
  };
}

describe('pickNearest (address-on-street fallback)', () => {
  it('returns the parcel whose centroid is closest to the point', () => {
    const a = square(4.8300, 45.7550); // near
    const b = square(4.8400, 45.7560); // far
    const point = { lon: 4.8305, lat: 45.7551 };
    expect(pickNearest([b, a], point.lon, point.lat)?.id).toBe(a.id);
  });

  it('returns null for an empty list', () => {
    expect(pickNearest([], 4.83, 45.75)).toBeNull();
  });
});

describe('pickNearest on uneven parcels', () => {
  it('prefers the large parcel along the street to a small one further away', () => {
    const large = square(4.832, 45.755, 0.0015); // outline 0.0005° east of the point
    const small = square(4.8289, 45.755, 0.0001); // centre closer, outline 0.001° west
    expect(pickNearest([small, large], 4.83, 45.755)?.id).toBe(large.id);
  });
});

describe('gpuFileUrl', () => {
  const doc = { partition: 'DU_64102', gpu_doc_id: 'e5bdd76ef742f32cf7e8df73f161b034' };
  it('keeps the zone fragment, and only trusts urlfic when it is a link', () => {
    expect(gpuFileUrl({ ...doc, nomfic: '64102_reglement_20250927.pdf#UB' })).toMatch(/_20250927\.pdf#UB$/);
    expect(gpuFileUrl({ urlfic: '52295_rapport_20080307.pdf' })).toBeUndefined();
    expect(gpuFileUrl({ nomfic: null, urlfic: 'https://example.fr/plu.pdf' })).toBe('https://example.fr/plu.pdf');
  });
});
