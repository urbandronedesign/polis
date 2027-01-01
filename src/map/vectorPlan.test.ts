import { describe, expect, it } from 'vitest';
import { planLayers, recolour, toned, tonedRgb } from './vectorPlan';
import { QUIET } from './map';

const NIGHT = { 'raster-saturation': -1, 'raster-brightness-min': 0.82, 'raster-brightness-max': 0.1 };
const AS_IS = { 'raster-saturation': 0, 'raster-brightness-min': 0, 'raster-brightness-max': 1 };

describe('the vector plan takes the looks of the images', () => {
  it('leaves colours alone when nothing is asked', () => expect(tonedRgb([255, 176, 10], AS_IS)).toEqual([255, 176, 10]));
  it('greys and pales under a surface: black at the floor, white stays white', () => {
    expect(tonedRgb([0, 0, 0], QUIET.plan)).toEqual([102, 102, 102]);
    expect(tonedRgb([255, 255, 255], QUIET.plan)).toEqual([255, 255, 255]);
    expect(new Set(tonedRgb([255, 0, 0], QUIET.plan)).size).toBe(1);
  });
  it('turns over at night: paper dark, ink pale', () => {
    expect(tonedRgb([255, 255, 255], NIGHT)[0]).toBe(26);
    expect(tonedRgb([0, 0, 0], NIGHT)[0]).toBe(209);
  });
  it('a thin colour over another gives the same as the two together, as in an image', () => {
    const [a, b] = [[222, 70, 14], [252, 246, 189]];
    const mix = (x: number[], y: number[]) => x.map((v, i) => v * 0.5 + y[i] * 0.5);
    tonedRgb(mix(a, b), NIGHT).forEach((v, i) => expect(Math.abs(v - mix(tonedRgb(a, NIGHT), tonedRgb(b, NIGHT))[i])).toBeLessThanOrEqual(1));
  });
  it('keeps the transparency, and what is not a colour', () => {
    expect(toned('rgba(255, 255, 255, 0.5)', NIGHT)).toBe('rgba(26, 26, 26, 0.5)');
    expect(toned('visible', NIGHT)).toBe('visible');
    expect(recolour({ stops: [[6, '#FFFFFF'], [9, '#000000']] }, NIGHT)).toEqual({ stops: [[6, 'rgba(26, 26, 26, 1)'], [9, 'rgba(209, 209, 209, 1)']] });
  });
});

describe('IGN’s style', () => {
  const style = { sources: { plan_ign: { url: 'https://elsewhere.example/x' } }, layers: [
    { id: 'parcel-fill', type: 'fill', source: 'plan_ign', 'source-layer': 'a', paint: { 'fill-pattern': 'Sable' } },
    { id: 'metro', type: 'symbol', source: 'plan_ign', 'source-layer': 'b', layout: { 'icon-image': 'Metro', visibility: 'none' } },
    { id: 'fond', type: 'background' },
  ] };
  it('is read under our own names, source and icons', () => {
    const { layers, images } = planLayers(style);
    expect(layers.map((l) => [l.id, (l as { source: string }).source])).toEqual([['ign_vector/0', 'ign_vector'], ['ign_vector/1', 'ign_vector']]);
    expect(images).toEqual(['ign:Sable', 'ign:Metro']);
    expect(layers[1].layout).toEqual({ 'icon-image': 'ign:Metro', visibility: 'none' });
  });
  it('is refused when it is something else', () => { for (const x of [null, {}, { layers: [] }, 'x']) expect(() => planLayers(x)).toThrow(); });
});
