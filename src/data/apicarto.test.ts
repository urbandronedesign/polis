import { describe, it, expect } from 'vitest';
import { pickNearest, type Geometry } from './apicarto';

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
