import { describe, expect, it } from 'vitest';
import { drawTrees, describeTree, treeAt, type TreeItem } from './trees';
import { crownLines, groupOf, habitOf, plantingCodes, speciesKey, taxon, TREE_GROUPS } from './tree-style';

describe('trees: one look in every view', () => {
  it('reads a Latin name, with hybrids, cultivars and "sp."', () => {
    expect(taxon('Platanus x hispanica')).toEqual({ genus: 'platanus', species: 'hispanica' });
    expect(taxon('Prunus serrulata ‘Kanzan’')).toEqual({ genus: 'prunus', species: 'serrulata' });
    expect(taxon('Tilia sp.')).toEqual({ genus: 'tilia', species: null });
    expect(taxon("Malus 'Evereste'")).toEqual({ genus: 'malus', species: null });
    for (const none of [null, '', 'Non spécifié', 'n. sp.', undefined]) expect(taxon(none)).toBeNull();
  });
  it('reads Cedrela as Toona, except a species that is a true Cedrela', () => {
    expect(plantingCodes(['Cedrela', 'Toona sinensis', 'Cedrela sinensis', 'Cedrus libani', 'Cedrela odorata'])).toEqual(new Map([['cedrela odorata', 'Ced.odo'], ['cedrus libani', 'Ced.lib'], ['toona', 'Too.'], ['toona sinensis', 'Too.sin']]));
  });
  it('groups by genus, never guesses an unknown one', () => {
    expect(groupOf('Quercus ilex')).toBe('chenes');
    expect(groupOf('Celtis australis')).toBe('autres');
    expect(['Styphnolobium japonicum', 'Gleditsia triacanthos', 'Robinia pseudoacacia'].map(groupOf)).toEqual(Array(3).fill('fabacees'));
    expect(groupOf('Hesperotropsis leylandii')).toBe('coniferes');
    expect(groupOf('Non spécifié n. sp.')).toBe('inconnu');
    expect(new Set(TREE_GROUPS.flatMap((g) => [g.light])).size).toBe(TREE_GROUPS.length);
  });
  it('knows conifers and palms, leaves other foliage to the data', () => {
    expect(habitOf('Taxodium distichum')).toBe('conifere-caduc');
    expect(habitOf('Pinus nigra')).toBe('conifere');
    expect(habitOf('Quercus ilex')).toBe('inconnu');
    expect(habitOf('Quercus ilex', 'persistant')).toBe('persistant');
    expect(habitOf(null)).toBe('inconnu');
    expect(habitOf(null, 'persistant', 'conifere')).toBe('conifere');
  });
  it('gives each species its own code, whatever the order', () => {
    const l = ['Prunus serrulata', 'Prunus serrula', 'Tilia sp.', 'Platanus x hispanica', null, 'Platanus x hispanica'];
    const c = plantingCodes(l);
    expect(c.get('platanus hispanica')).toBe('Pla.his');
    expect(c.get('tilia')).toBe('Til.');
    expect(c.get('?')).toBe('?');
    expect([c.get('prunus serrula'), c.get('prunus serrulata')]).toEqual(['Pru.serr', 'Pru.sert']);
    expect(plantingCodes(['Prunus serrulata']).get('prunus serrulata')).toBe('Pru.sert'); // alone, still the same code
    expect(plantingCodes(['Prunus serrulata', 'Prunus serotina']).get('prunus serotina')).toBe('Pru.sero');
    expect([...plantingCodes(['Rosa canina', 'Rosa cannabina', 'Rosmarinus canus']).values()]).toEqual(['Rosa.canina', 'Rosa.cannabina', 'Rosmarinus.canus']);
    expect(new Set(c.values()).size).toBe(c.size);
    expect([...plantingCodes([...l].reverse())]).toEqual([...c]);
    expect(speciesKey("Prunus serrulata 'Kanzan'")).toBe('prunus serrulata');
  });
  it('draws a different outline for each foliage, inside the radius', () => {
    const shapes = (['caduc', 'persistant', 'conifere', 'conifere-caduc', 'palmier', 'inconnu'] as const).map((h) => crownLines(h, 4, [10, 20]));
    expect(new Set(shapes.map((s) => `${s.length}/${s.flat().length}`)).size).toBe(6);
    for (const s of shapes) for (const [x, y] of s.flat()) expect(Math.hypot(x - 10, y - 20)).toBeLessThanOrEqual(4.0001);
  });
});

const tree = (id: string, latin: string | null, more: Partial<TreeItem> = {}): TreeItem =>
  ({ id, at: [0, 0], name: null, latin, height: null, girth: null, habit: 'inconnu', crown: null, remarkable: false, more: [], source: 'Test', ...more });

describe('trees on the main map', () => {
  it('counts by group in the fixed order, species inside', () => {
    const d = drawTrees([tree('a', 'Tilia tomentosa'), tree('b', 'Platanus x hispanica'), tree('c', 'Tilia tomentosa'), tree('d', null)]);
    expect(d.rows.filter((r) => r.pick).map((r) => [r.pick, r.value])).toEqual([['platane', '1'], ['tilleul', '2'], ['inconnu', '1']]);
    expect(d.rows[1].under).toMatchObject([{ code: 'Til.tom', value: '2', pick: 'tilleul/tilia tomentosa' }]);
  });
  it('fills a given crown only, and draws none when nothing is known', () => {
    const d = drawTrees([
      tree('a', 'Tilia cordata', { crown: { radius: 4, basis: 'given' } }), tree('b', 'Tilia cordata', { crown: { radius: 4, basis: 'estimated' } }), tree('c', 'Tilia cordata'),
    ]);
    expect(d.fills.map((f) => f.key)).toEqual(['a']);
    expect(d.fills[0].over).toBe(true);
    expect(d.strokes.flatMap((s) => s.key ?? [])).toEqual(['a', 'b']);
    expect(d.dots).toHaveLength(3);
    const width = (k: string) => d.strokes.find((s) => s.key === k)!;
    expect([width('b').width, width('b').opacity]).toEqual([0.8, 0.6]);
    expect(width('a').width).toBeGreaterThan(1.3);
  });
  it('stays calm when no species is known: no code, no choice', () => {
    const d = drawTrees([tree('a', null), tree('b', null)]);
    expect(d.marks).toHaveLength(0);
    expect(d.rows.some((r) => r.pick)).toBe(false);
    expect(d.legend).toContain('Aucune essence');
  });
  it('says what is missing in the card, and quotes a height class', () => {
    expect(describeTree(tree('a', null))).toContain('Essence non renseignée · hauteur non renseignée');
    expect(describeTree(tree('a', 'Tilia cordata', { height: '6 à 10 m' }))).toContain('6 à 10 m de haut');
    const card = describeTree(tree('a', 'Tilia cordata', { crown: { radius: 3.03, basis: 'estimated', range: [4.4, 7.4] } }));
    expect(card).toContain('couronne ≈ 6 m, estimée (le plus souvent 4 à 7 m)');
    expect(describeTree(tree('a', 'Tilia cordata', { crown: { radius: 3.15, basis: 'given' } }))).toContain('couronne 6,3 m, donnée par la source');
  });
  it('rings, without a crown or a count, a place its register calls empty', () => {
    const d = drawTrees([tree('a', 'Tilia cordata'), tree('b', 'Acer campestre', { doubtful: true, crown: { radius: 4, basis: 'given' } })]);
    expect(d.total).toContain('1 arbre');
    expect(d.fills).toHaveLength(0);
    expect(d.dots[1]).toMatchObject({ color: '#ffffff' });
    expect(d.rows.map((r) => r.c.label)).toContain('Vides selon la ville, à vérifier');
  });
  it('aims at the nearest trunk, or at a crown', () => {
    const l = [tree('a', null, { crown: { radius: 5, basis: 'given' } }), tree('b', null, { at: [8, 0] })];
    expect(treeAt(l, [4.5, 0], 1)?.id).toBe('a');
    expect(treeAt(l, [7.8, 0], 1)?.id).toBe('b');
    expect(treeAt(l, [30, 0], 1)).toBeNull();
  });
});
