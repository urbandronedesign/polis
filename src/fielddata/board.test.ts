import { describe, expect, it } from 'vitest';
import type { ThemeTools } from '../context/theme';
import { makeFrame, type Pt } from '../volume/frame';
import { drawSheet } from './board';
import type { FieldData, Item } from './model';
import { shareable } from './show';

const frame = makeFrame(-1.5584, 47.2201);
const at = (x: number, y: number) => frame.toLonLat([x, y]);
const tools = { view: { x0: -80, y0: -80, x1: 80, y1: 80 }, scale: 1000, k: 1, mm: 1, put: ([x, y]: Pt): Pt => [100 + x, 100 - y], label: (_: Pt, __: number, s: string) => `<text>${s}</text>` } as unknown as ThemeTools;
const item = (p: Partial<Item>): Item => ({ id: 'a', kind: 'note', title: '', text: '', tags: {}, where: { at: at(0, 0), how: 'main', error: 2 }, ...p });

describe('survey sheet', () => {
  const data: FieldData = { layers: [], items: [
    item({ id: 'a', title: 'Banc <script>', where: { at: at(20, 30), how: 'gps', error: 3 } }), item({ id: 'b', title: 'Loin', where: { at: at(300, 0), how: 'gps', error: 3 } }),
    item({ id: 'c', kind: 'entretien', text: 'Secret', consent: { given: false, what: '' } }), item({ id: 'd', kind: 'photo', title: 'Visage', file: { sha256: 'b'.repeat(64), size: 1, name: 'photo.jpg', kind: 'image', source: '', licence: '', author: '', date: '', frame: null } }),
    item({ id: 'e', kind: 'comptage', where: { at: at(-10, -10), how: 'main', error: 2 }, count: { minutes: 10, by: [{ name: 'À pied', n: 12 }] } }),
  ] };
  const kept = shareable(data);
  const s = drawSheet({ data, kept, held: data.items.length - kept.length, frame, pictures: new Map([['b'.repeat(64), 'data:x']]) }, tools);
  it('puts signs at their true place, and never moves them', () => { expect(s.over).toContain('translate(120 70)'); expect(s.over).toContain('translate(90 110)'); });
  it('leaves out what is sensitive, and says so', () => {
    const all = JSON.stringify(s);
    for (const w of ['Secret', 'Visage', 'data:x']) expect(all).not.toContain(w);
    expect(all).toContain('2 éléments non dessinés');
    expect(all).toContain('1 hors de la feuille');
    expect(all).toContain('pas pour la journée');
    expect(s.total).toContain('2 observations');
  });
});
