import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFrame } from '../../volume/frame';
import { crownOf, describe as card, essences, forget, loadTrees, registerOf, summary } from './index';
import { sourceText } from './index';
import { crownText } from './crown';
import { merge } from './merge';
import type { RawTree, Vacant } from './model';
import { isGreen, loadProtections, spelt } from './protected';
import { cacheDel } from '../cache';
import { foliage, frenchName, latinOf, parseLatin, printLatin, shapeOf } from './names';
import { readOsm } from './osm';
import { formOf, REGISTERS, registerFor, stageOf } from './registers';

// Rows as the services answered on 27 December 2026, shortened to the fields asked for.
const PARIS = [
  { idbase: 299005, libellefrancais: 'Paulownia', genre: 'Paulownia', espece: 'tomentosa', varieteoucultivar: null, circonferenceencm: 20, hauteurenm: 5, remarquable: 'NON', geo_point_2d: { lon: 2.3793376744707886, lat: 48.8572370505864 } },
  { idbase: 225705, libellefrancais: 'Platane', genre: 'Platanus', espece: 'x hispanica', varieteoucultivar: null, circonferenceencm: 30, hauteurenm: 5, remarquable: 'NON', geo_point_2d: { lon: 2.380327402484391, lat: 48.85817684502392 } },
  { idbase: 268472, libellefrancais: 'Poirier à fleurs', genre: 'Pyrus', espece: 'calleryana', varieteoucultivar: "''Chanticleer''", circonferenceencm: 60, hauteurenm: 0, remarquable: 'NON', geo_point_2d: { lon: 2.3794109299721935, lat: 48.859428591225615 } },
];
const OSM = { elements: [
  { type: 'node', id: 6150364584, lat: 48.8572371, lon: 2.3793377, tags: { circumference: '0.9', genus: 'Tilia', height: '10', leaf_type: 'broadleaved', natural: 'tree', 'ref:FR:Paris:arbre': '299005', species: 'Tilia tomentosa' } },
  { type: 'node', id: 4510857221, lat: 47.3237577, lon: 5.0443617, tags: { leaf_type: 'broadleaved', natural: 'tree', source: 'survey;Dijon Orthophotographie 2013' } },
] };
const LYON = [
  { genre: 'Emplacement libre', espece: null, variete: null, essencefrancais: 'Emplacement libre', circonference_cm: 0, hauteurtotale_m: 0, diametrecouronne_m: 0, dateplantation: null, identifiant: 101016, geo_point_2d: { lon: 4.84463361, lat: 45.75478939 } },
  { genre: 'Acer', espece: 'cappadocicum', variete: 'Rubrum', essencefrancais: 'Érable de Colchide rouge', circonference_cm: 25, hauteurtotale_m: 6, diametrecouronne_m: 3, dateplantation: '2022-02-26', identifiant: 523263, geo_point_2d: { lon: 4.84571524, lat: 45.75535969 } },
];
const NANTES = [
  { id_emplacement: 3121, lib_genre: 'Platanus', lib_espece: 'acerifolia (x)', variete: null, lib_hauteur_totale: '16-20 m', diametre: 91, diametre_estime_couronne: 19, annee_plantation: '1931', statut: 'Planté', geo_point_2d: { lon: -1.5563810065708517, lat: 47.21361760628794 } },
  { id_emplacement: 28183, lib_genre: null, lib_espece: null, variete: null, lib_hauteur_totale: null, diametre: null, diametre_estime_couronne: null, annee_plantation: null, statut: 'A qualifier', geo_point_2d: { lon: -1.532180722049595, lat: 47.21422295523544 } },
];
const STRASBOURG = { geo_point_2d: { lon: 7.7518728532, lat: 48.5861046849 }, num_arbre: '16252', genre: 'Populus', si_essence: 'Populus nigra Italica', si_hauteur: '26', si_largeur_couronne: '12', si_diametre_fut: '85' };

const read = (id: string, r: Record<string, unknown>): RawTree => { const t = registerOf(id)!.read(r); if (!t || 'vacant' in t) throw new Error('no tree'); return t; };
const empty = (id: string, r: Record<string, unknown>): Vacant | null => { const t = registerOf(id)!.read(r); if (t && !('vacant' in t)) throw new Error('a tree'); return t; };
const frame = makeFrame(2.379, 48.859);
const name = (s: string) => { const t = parseLatin(s); return t && printLatin(t); };

describe('scientific names', () => {
  it('reads every spelling met in the registers', () => {
    for (const s of ['Platanus x hispanica', 'Platanus acerifolia (x)', 'Platanus acerifolia x', 'Platanus ×hispanica', 'Platanus × hispanica', 'PLATANUS acerifolia (x)']) expect(name(s)).toBe('Platanus × hispanica');
    expect(name('Styphnolobium - japonicum')).toBe('Styphnolobium japonicum');
    expect(name('Cedrela')).toBe('Toona');
    expect(name('Cedrela odorata')).toBe('Cedrela odorata');
    expect(name('Olea europea')).toBe('Olea europaea');
    expect(name('Sophora japonica')).toBe('Styphnolobium japonicum');
    expect(name("Pirus calleryana 'Chanticleer'")).toBe('Pyrus calleryana ‘Chanticleer’');
    expect(name("Quercus robur 'Fastigiata' (Syn. 'Pyramidalis')")).toBe('Quercus robur ‘Fastigiata’');
    expect(name("Fraxinus excelsior 'Westhof's Glorie'")).toBe("Fraxinus excelsior ‘Westhof's Glorie’");
    expect(name('Pinus nigra ssp nigra')).toBe('Pinus nigra subsp. nigra');
    expect(name('Cedrus libani subsp. Atlantica')).toBe('Cedrus atlantica');
    expect(name('Acer platanoïdes')).toBe('Acer platanoides');
    expect(name("Ulmus 'Lobel'")).toBe('Ulmus ‘Lobel’');
    expect(name('x Chitalpa tashkentensis')).toBe('× Chitalpa tashkentensis');
  });
  it('merges the names that made two trees of one', () => {
    const same: Record<string, string[]> = {
      'Sorbus aria': ['Aria edulis'], 'Sorbus torminalis': ['Torminalis glaberrima'], 'Sorbus domestica': ['Cormus domestica'], 'Cupressus arizonica': ['Hesperocyparis arizonica'],
      'Quercus robur': ['Quercus pedonculata', 'Quercus pedunculata'], 'Quercus frainetto': ['Quercus conferta'], 'Quercus canariensis': ['Quercus mirbeckii'], 'Malus domestica': ['Malus communis'],
      'Crataegus laevigata': ['Crataegus oxyacantha'], 'Trachycarpus fortunei': ['Trachycarpus excelsa'], 'Aesculus hippocastanum': ['Aesculus hyppocastanum'],
      '× Hesperotropsis leylandii': ['x Cupressocyparis leylandii', 'Cupressus leylandii', 'Hesperotropsis leylandii'], 'Xanthocyparis nootkatensis': ['Callitropsis nootkatensis', 'Chamaecyparis nootkatensis'],
    };
    for (const [now, olds] of Object.entries(same)) for (const s of olds) expect(name(s)).toBe(now);
    expect(frenchName(parseLatin('Zelkova carpinifolia')!)).toBe('Zelkova du Caucase');
    expect(frenchName(parseLatin('Pyrus calleryana')!)).toBe('Poirier de Callery');
  });
  it('takes neither filler, number nor author for a species, and a cultivar for a cultivar', () => {
    for (const s of ['Malus autre', 'Malus à fleur', 'Malus fruit', 'Malus n. sp.', 'Malus 12', 'Malus Mill.', 'Malus L.']) expect(parseLatin(s)).toMatchObject({ genus: 'Malus', species: null, cultivar: null });
    expect(name('Prunus kanzan')).toBe('Prunus ‘Kanzan’');
    expect(name('Prunus accolade')).toBe('Prunus ‘Accolade’');
    expect(name('Prunus pissardii')).toBe('Prunus cerasifera ‘Pissardii’');
    expect(name('Tilia cordata Mill.')).toBe('Tilia cordata');
    // As Nantes, Rennes and Paris write them.
    for (const [genre, espece, variete, now] of [['Quercus', 'robur', '826', 'Quercus robur'], ['Malus', 'autre', 'Autre', 'Malus'], ['Acer', 'palmatum', 'n. sp.', 'Acer palmatum'], ['Tilia', 'cordata', 'Non renseigné', 'Tilia cordata'],
      ['Ulmus', 'n. sp.', "''Nanguen'' LUTECE", 'Ulmus ‘Nanguen’'], ['Fraxinus', 'excelsior', "''Westhof''s Glorie''", "Fraxinus excelsior ‘Westhof's Glorie’"], ['Malus', 'domestica', 'Royal gala ®', 'Malus domestica ‘Royal gala’'],
      ['Pyrus', 'communis', "''Bonne Louise d''Avranches''", "Pyrus communis ‘Bonne Louise d'Avranches’"], ['Pyrus', 'communis', "''Doyenné du Comice'' COMICE", 'Pyrus communis ‘Doyenné du Comice’']]) expect(name(read('paris', { ...PARIS[1], genre, espece, varieteoucultivar: variete }).latin!)).toBe(now);
  });
  it('keeps the genus alone when the species is not said', () => {
    for (const s of ['Quercus', 'Quercus sp.', 'Quercus n. sp.', 'Quercus hybride', 'Quercus vide']) expect(parseLatin(s)).toMatchObject({ genus: 'Quercus', species: null });
    expect(frenchName(parseLatin('Quercus sp.')!)).toBe('Chêne');
  });
  it('is no name at all when the source says it does not know', () => {
    for (const s of ['', null, 'Non spécifié', 'Non renseigné', 'Non déterminé', '0_Genre.inconnu', 'Indéterminé', 'Essence non définie', 'Autre']) expect(parseLatin(s)).toBeNull();
  });
  it('gives no French name to a species it does not hold, not even that of its genus', () => {
    expect(frenchName(parseLatin('Tilia flavescens')!)).toBeNull();
    expect(frenchName(parseLatin('Tilia henryana')!)).toBe('Tilleul de Henry');
    expect(frenchName(parseLatin('Tilia cordata')!)).toBe('Tilleul à petites feuilles');
  });
  it('translates a French name only when it is exactly one of the table', () => {
    expect(latinOf('arbre de judee')).toMatchObject({ genus: 'Cercis', species: 'siliquastrum' });
    expect(latinOf('Platane')).toMatchObject({ genus: 'Platanus', species: null });
    expect(latinOf('Grand arbre')).toBeNull();
  });
  it('does not say deciduous or evergreen where the genus holds both', () => {
    expect(foliage(parseLatin('Quercus'))).toEqual({ leaf: 'feuillu', cycle: null });
    expect(foliage(parseLatin('Quercus ilex')).cycle).toBe('persistant');
    expect(foliage(parseLatin('Quercus robur')).cycle).toBe('caduc');
    expect(foliage(parseLatin('Quercus x turneri')).cycle).toBeNull();
    for (const s of ['Eucommia ulmoides', 'Halesia carolina', "Prunus 'Kanzan'"]) expect(foliage(parseLatin(s)).cycle).toBe('caduc');
    expect(foliage(parseLatin('Cordyline australis')).cycle).toBe('persistant');
    expect(foliage(parseLatin('Metasequoia glyptostroboides'))).toEqual({ leaf: 'conifere', cycle: 'caduc' });
    expect(foliage(null)).toEqual({ leaf: null, cycle: null });
  });
  it('takes the outline from the cultivar first', () => {
    expect(shapeOf(parseLatin('Populus nigra Italica'))).toBe('colonne');
    expect(shapeOf(parseLatin("Fagus sylvatica 'Pendula'"))).toBe('pleureur');
    expect(shapeOf(parseLatin('Betula pendula'))).toBe('rond');
    expect(shapeOf(parseLatin("Tilia cordata 'Green Spire'"))).toBe('rond');
    expect(shapeOf(parseLatin('Cedrus atlantica'))).toBe('cone');
    expect(shapeOf(parseLatin('Cedrus atlantica'), true)).toBe('tabulaire');
    expect(shapeOf(parseLatin('Cedrus deodara'), true)).toBe('cone');
    expect(shapeOf(parseLatin('Pinus pinea'))).toBe('parasol');
    expect(["Acer platanoides 'Globosum'", "Robinia pseudoacacia 'Umbraculifera'"].map((s) => shapeOf(parseLatin(s)))).toEqual(['boule', 'boule']);
    expect(["Acer platanoides 'Columella'", "Pyrus calleryana 'Chanticleer'"].map((s) => shapeOf(parseLatin(s)))).toEqual(['colonne', 'colonne']);
    expect(shapeOf(null)).toBe('rond');
  });
});

describe('registers', () => {
  it('reads a row of each kind', () => {
    expect(read('paris', PARIS[1])).toMatchObject({ id: 'paris:225705', latin: 'Platanus x hispanica', girth: 30, height: { min: 5, max: 5 } });
    expect(read('paris', PARIS[2]).height).toBeNull(); // 0 is "not measured"
    expect(read('lyon', LYON[1])).toMatchObject({ crown: 3, planted: 2022, girth: 25 });
    expect(read('strasbourg', STRASBOURG)).toMatchObject({ girth: 267, crown: 12, height: { min: 26, max: 26 } });
  });
  it('leaves out empty pits, stumps and places without a tree', () => {
    expect(empty('lyon', { ...LYON[0], datereleve: '2021-07-27' })).toEqual({ vacant: true, lonLat: [4.84463361, 45.75478939], seen: '2021-07-27' });
    expect(empty('lyon', { ...LYON[0], genre: 'Souche' })).toMatchObject({ what: 'une souche' });
    expect(empty('nantes', NANTES[1])).toMatchObject({ vacant: true, unsure: true });
    expect(empty('nantes', { ...NANTES[1], lib_genre: 'EMPLACEMENT CONSERVE', statut: 'Planté' })!.unsure).toBeUndefined();
    const b = { gid: 1, espece: 'Tilia cordata', geo_point_2d: { lon: -0.58, lat: 44.84 } };
    for (const more of [{ statut: 'SOUCHE' }, { statut: 'MORT' }, { statut: 'VIVANT', date_disparition: '2024-01-01' }]) expect(empty('bordeaux', { ...b, ...more })).toMatchObject({ vacant: true, what: 'une souche, un arbre mort ou un emplacement vide' });
    expect(empty('bordeaux', { ...b, statut: 'SOUCHE', date_disparition: '2021-04-29' })!.gone).toBe('2021-04-29');
    expect(read('bordeaux', { ...b, statut: 'VIVANT', forme: 'SEMI_LIBRE', cepee: true }).form).toEqual({ label: 'semi libre, cépée', cut: false });
    expect(empty('bordeaux', { ...b, statut: 'PROJET' })).toBeNull();
    expect(read('bordeaux', { ...b, statut: 'VIVANT' }).latin).toBe('Tilia cordata');
    expect(empty('rennes', { id: 1, genre: 'Tilia', abattu: 1, geo_point_2d: { lon: -1.67, lat: 48.11 } })?.vacant).toBe(true);
  });
  it('reads the published pruning form and stage, in their words', () => {
    expect(['Semi-Libre', 'SEMI_LIBRE', '3 - Semi libre', 'Port libre', 'Cépée', '1 - Naturelle', 'LIBRE', 'SEMI_LIBRE_ISSU_D_UNE_CONVERSION'].map((s) => formOf(s)!.cut)).toEqual(Array(8).fill(false));
    expect(['Maintien en volume réduit', 'ARCHITECTURE_SUR_TETE_DE_CHAT', 'Trogne', 'Têtard', '5 - Architecturée en rideaux', 'Semi-libre contenu'].map((s) => formOf(s)!.cut)).toEqual(Array(6).fill(true));
    expect(formOf('ARCHITECTURE_SUR_TETE_DE_CHAT')!.label).toBe('architecture sur tête de chat');
    expect(['Sans arbre', '0 - Sans objet', 'Non renseigné', '', null].map(formOf)).toEqual(Array(5).fill(null));
    expect(['Jeune (arbre)Adulte', 'Jeune (arbre)', 'SENESCENT', '2 - Jeune adulte', 'Non renseigné'].map(stageOf)).toEqual(['jeune adulte', 'jeune', 'sénescent', 'jeune adulte', null]);
  });
  it('keeps height classes as classes', () => {
    expect(read('nantes', NANTES[0]).height).toEqual({ min: 16, max: 20 });
    const t = (v: string) => read('toulouse', { id: 1, genre: 'Celtis', espece: 'sp.', hauteur_approx_forestry: v, geo_point_2d: { lon: 1.44, lat: 43.6 } }).height;
    expect([t('2 - 7 à 12m'), t('1 - < à 7m'), t('4 - > à 20m')]).toEqual([{ min: 7, max: 12 }, { min: 0, max: 7 }, { min: 20, max: null }]);
  });
  it('refuses a row without a position rather than losing it', () => {
    expect(() => read('paris', { ...PARIS[1], geo_point_2d: null })).toThrow('sans position');
  });
  it('knows which register to ask, or none', () => {
    const at = (lon: number, lat: number) => registerFor({ w: lon - 0.002, s: lat - 0.002, e: lon + 0.002, n: lat + 0.002 })?.id ?? null;
    expect([at(2.379, 48.859), at(-1.556, 47.2136), at(5.042, 47.323)]).toEqual(['paris', 'nantes', null]);
    for (const r of REGISTERS) expect(r.credit).toMatch(/ODbL|Licence Ouverte/);
  });
});

describe('one tree, once', () => {
  const base = { latin: 'Tilia cordata' };
  const city = (id: string, x: number): RawTree => ({ ...base, id: `paris:${id}`, ref: id, lonLat: frame.toLonLat([x, 0]) });
  const node = (id: number, x: number, tags: Record<string, string> = {}) => { const [lon, lat] = frame.toLonLat([x, 0]); return { type: 'node', id, lon, lat, tags: { natural: 'tree', ...tags } }; };
  const both = (c: RawTree[], o: ReturnType<typeof node>[], keys: string[] = []) => merge(frame, c, readOsm({ elements: o }), keys);

  it('pairs the nearest under 4 m, one to one, along a row planted every 5 m', () => {
    const { trees, both: n } = both([0, 5, 10, 15].map((x) => city(String(x), x)), [2, 7, 12, 17].map((x) => node(x, x)));
    expect(n).toBe(4);
    expect(trees).toHaveLength(4);
  });
  it('keeps a tree only OpenStreetMap has, and says so', () => {
    const { trees } = both([city('1', 0)], [node(1, 0.5), node(2, 9, { species: 'Acer campestre' })]);
    expect(trees.map((t) => [t.register, t.osm, t.latin])).toEqual([['paris', 1, 'Tilia cordata'], [null, 2, 'Acer campestre']]);
  });
  it('does not draw a second point on the trunk of a paired tree, nor a tree mapped twice', () => {
    expect(both([city('1', 0)], [node(1, 0.2), node(2, 2)]).trees).toHaveLength(1);
    expect(both([], [node(1, 0), node(2, 0.3)]).trees).toHaveLength(1);
  });
  it('leaves a tree out only when the city dates its end after the last edit of the map', () => {
    const pit = (x: number, more: Partial<Vacant> = {}): Vacant => ({ vacant: true, lonLat: frame.toLonLat([x, 0]), ...more });
    const osm = readOsm({ elements: [{ ...node(1, 2, { species: 'Acer campestre', height: '9' }), timestamp: '2020-05-01T10:00:00Z' }, node(2, 20), node(3, 41)] });
    const one = (p: Vacant) => merge(frame, [], osm.slice(0, 1), [], [p]);
    expect(one(pit(0, { gone: '2021-04-29' }))).toMatchObject({ felled: 1, onPits: 0, trees: [] });
    // Same day, earlier, a survey only, no date at all: it stays.
    for (const p of [pit(0, { gone: '2020-05-01' }), pit(0, { gone: '2019-01-01' }), pit(0, { seen: '2024-01-01' }), pit(0)]) expect(one(p)).toMatchObject({ felled: 0, onPits: 1, trees: [{ doubtful: true }] });
    // No date on the side of the map either.
    expect(merge(frame, [], osm.slice(1, 2), [], [pit(20, { gone: '2025-01-01' })])).toMatchObject({ felled: 0, onPits: 1 });
    const { trees } = merge(frame, [], osm, [], [pit(0), pit(40, { unsure: true })]);
    expect(trees.map((t) => [t.osm, t.doubtful, t.note])).toEqual([[1, true, expect.stringMatching(/^La ville note un emplacement vide ; /)], [2, false, null], [3, false, expect.stringContaining('« à qualifier »')]]);
    expect(crownOf(trees[0])).toBeNull();
    // A tree of the register beside an old stump keeps its OpenStreetMap twin.
    expect(merge(frame, [city('1', 3)], osm.slice(0, 1), [], [pit(0)])).toMatchObject({ both: 1, felled: 0, onPits: 0 });
  });
  it('keeps the living trees of Nantes and Lyon that stand on a place noted empty', () => {
    // Positions, days and register rows as published on 27 December 2026; IGN's photos show their crowns.
    const nantes: [number, number, number, number, number, string][] = [
      [10029341065, 47.2126964, -1.5573094, 47.21269529851817, -1.557316615663365, '2021-09-17'], [10029341066, 47.2127438, -1.5571974, 47.21274228099671, -1.5571995553934115, '2021-09-17'],
      [10897211256, 47.2126455, -1.557424, 47.212648993668324, -1.5574254527363305, '2021-09-17'], [10897211324, 47.213378, -1.5556524, 47.21337091918256, -1.5556525067553935, '2021-09-17'],
      [11167518537, 47.2132449, -1.5566851, 47.213247194035354, -1.5566862864592994, '2021-09-17'], [11167518587, 47.2136667, -1.5556271, 47.21366661126999, -1.5556287644913027, '2015-10-13'],
      [11167518623, 47.2138759, -1.5554551, 47.21388587287515, -1.5554483342296614, '2021-09-17'],
    ];
    const lyon: [number, number, number, number, number, string, string, string][] = [
      [9520704625, 45.7748029, 4.8115581, 45.7748048, 4.81153763, '2021-07-27', 'Emplacement libre', '2022-11-08'], [9891067472, 45.7664297, 4.8360724, 45.76643251, 4.83607037, '2021-08-04', 'Souche', '2022-07-16'],
      [7570984571, 45.7438653, 4.8759135, 45.74386575, 4.87591385, '2014-07-30', 'Emplacement libre', '2020-05-29'],
    ];
    const osmNode = (id: number, lat: number, lon: number, day: string) => ({ type: 'node', id, lat, lon, timestamp: `${day}T12:00:00Z`, tags: { natural: 'tree' } });
    const n = merge(makeFrame(-1.5565, 47.213), [], readOsm({ elements: nantes.map(([id, lat, lon]) => osmNode(id, lat, lon, '2024-04-17')) }), [],
      nantes.map(([, , , lat, lon, day]) => empty('nantes', { lib_genre: 'EMPLACEMENT CONSERVE', lib_espece: 'VIDE', statut: 'Planté', date_inventaire: day, geo_point_2d: { lon, lat } })!));
    expect(n).toMatchObject({ felled: 0, onPits: 7 });
    expect(n.trees.map((t) => t.osm)).toEqual(nantes.map(([id]) => id));
    expect(n.trees[5].note).toBe('La ville note un emplacement vide (relevé du 13/10/2015) ; OpenStreetMap y montre un arbre : peut-être replanté, à vérifier sur place.');
    const l = merge(makeFrame(4.84, 45.76), [], readOsm({ elements: lyon.map(([id, lat, lon, , , , , day]) => osmNode(id, lat, lon, day)) }), [],
      lyon.map(([, , , lat, lon, day, genre]) => empty('lyon', { genre, architecture: 'Sans arbre', datereleve: day, geo_point_2d: { lon, lat } })!));
    expect(l).toMatchObject({ felled: 0, onPits: 3 });
    expect(l.trees[1].note).toContain('une souche (relevé du 04/08/2021)');
    expect(summary(l.trees)).toMatchObject({ total: 0, doubtful: 3 });
  });
  it('marks, without drawing or counting it, a tree its register calls absent', () => {
    const [t] = merge(frame, [read('lyon', { ...LYON[1], architecture: 'Sans arbre' })], []).trees;
    expect(t).toMatchObject({ doubtful: true, height: null, crown: null, girth: null });
    expect(crownOf(t, 12)).toBeNull();
    expect(summary([t])).toMatchObject({ total: 0, doubtful: 1, species: 0 });
    expect(essences([t])).toEqual([]);
    expect(card(t).remarks.join()).toContain('« sans arbre »');
  });
  it('questions a lone word that is no genus', () => {
    const [t] = both([{ ...city('1', 0), latin: 'Betulus' }], []).trees;
    expect(t.note).toContain('à vérifier');
    expect(essences([t])[0].name).toBe('Betulus, à vérifier');
  });
  it('fills what the register leaves empty, naming OpenStreetMap', () => {
    const [t] = both([{ ...city('1', 0), latin: 'Tilia' }], [node(1, 1, { species: 'Tilia tomentosa', height: '12', diameter_crown: '6' })]).trees;
    expect(t).toMatchObject({ latin: 'Tilia tomentosa', taxonSource: 'osm', height: { value: { min: 12, max: 12 }, source: 'osm' }, crown: { value: 6, source: 'osm' } });
  });
  it('trusts the register where the tree was replaced since, and takes nothing of the old one', () => {
    const { trees } = merge(frame, [read('paris', PARIS[0])], readOsm({ elements: OSM.elements.slice(0, 1) }), registerOf('paris')!.osmKeys);
    expect(trees).toHaveLength(1);
    expect(trees[0]).toMatchObject({ name: 'Paulownia', osmSays: 'Tilia tomentosa', girth: { value: 20, source: 'registre' }, height: { value: { min: 5, max: 5 } } });
    expect(card(trees[0]).remarks.join()).toContain('à vérifier sur place');
  });
  it('follows the number even when the point was moved, not when it is another district', () => {
    const key = 'ref:FR:Paris:arbre';
    expect(both([city('7', 0)], [node(1, 12, { [key]: '7' })], [key]).trees).toHaveLength(1);
    expect(both([city('7', 0)], [node(1, 80, { [key]: '7' })], [key]).trees).toHaveLength(2);
  });
  it('never takes a species from a neighbour', () => {
    const { trees } = both([city('1', 0)], [node(2, 6, { leaf_type: 'broadleaved' }), node(3, 12)]);
    expect(trees.slice(1).map((t) => [t.name, t.latin, t.cycle])).toEqual([[null, null, null], [null, null, null]]);
    expect(card(trees[2]).title).toBe('Essence non renseignée');
  });
});

describe('OpenStreetMap', () => {
  it('reads units, and drops what is not a length', () => {
    const one = (tags: Record<string, string>) => readOsm({ elements: [{ type: 'node', id: 1, lat: 1, lon: 1, tags: { natural: 'tree', ...tags } }] })[0];
    expect(one({ circumference: '0.50265' }).girth).toBe(50);
    expect(one({ circumference: '95 cm' }).girth).toBe(95);
    expect(one({ circumference: '120' }).girth).toBeNull();
    expect(one({ height: '12 m' }).height).toEqual({ min: 12, max: 12 });
    expect(one({ height: 'grand' }).height).toBeNull();
    expect(one({ 'species:fr': 'arbre de Judée, à 3 troncs' }).french).toBe('arbre de Judée');
  });
});

describe('crowns', () => {
  const t = { crown: null, height: null, girth: null, taxon: null, shape: 'rond' as const };
  it('is given, estimated, or not drawn', () => {
    expect(crownOf({ ...t, crown: { value: 8, source: 'registre', basis: 'declared' } })).toEqual({ radius: 4, basis: 'given' });
    expect(crownText({ radius: 4, basis: 'given' })).toBe('8 m, donnée par la source');
    const [nantes] = merge(frame, [read('nantes', NANTES[0])], []).trees;
    expect(crownText(crownOf(nantes)!)).toBe('19 m, estimée par la ville');
    expect(crownOf({ ...t, height: { value: { min: 20, max: 20 }, source: 'registre', basis: 'declared' } })).toMatchObject({ radius: 5.5, basis: 'estimated', range: [expect.closeTo(8), expect.closeTo(13.4)] });
    expect(crownOf({ ...t, girth: { value: 80, source: 'registre', basis: 'declared' } })).toEqual({ radius: 3, basis: 'estimated' });
    expect(crownOf(t)).toBeNull();
    // A pollard keeps a thick trunk and a small head.
    expect(crownOf({ ...t, form: { label: 'têtard', cut: true }, girth: { value: 200, source: 'registre', basis: 'declared' } })).toBeNull();
  });
  it('is narrow for a column', () => {
    const height = { value: { min: 20, max: 20 }, source: 'registre' as const, basis: 'declared' as const };
    expect(crownOf({ ...t, height, shape: 'colonne', taxon: parseLatin('Quercus robur Fastigiata') })!.radius).toBeCloseTo(2.9);
  });
});

describe('asking', () => {
  afterEach(() => { vi.unstubAllGlobals(); forget(); });
  const box = { w: 2.376, s: 48.857, e: 2.382, n: 48.861 };
  const answer = (v: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, text: async () => (typeof v === 'string' ? v : JSON.stringify(v)) });
  const stub = (f: (url: string) => unknown) => { const g = vi.fn(async (u: string) => f(String(u))); vi.stubGlobal('fetch', g); return g; };
  const osmNone = Promise.resolve({ elements: [] });

  it('joins the register, its planting years and the map', async () => {
    stub((u) => answer(u.includes('peuplement') ? [{ idbase: '299005', dateplantation: '2022-01-03T01:00:00+00:00' }] : PARIS));
    const d = await loadTrees(frame, box, Promise.resolve({ elements: OSM.elements.slice(0, 1) }));
    expect(d.register).toMatchObject({ state: 'ok', count: 3, id: 'paris' });
    expect(d.trees[0].planted).toMatchObject({ value: 2022, source: 'registre' });
    expect(d).toMatchObject({ both: 1, missing: [], osm: { state: 'ok', count: 1 } });
  });
  it('adds why a tree is remarkable, and its page', async () => {
    stub((u) => answer(u.includes('arbresremarquables') ? [{ arbres_idbase: 225705, com_resume: 'Cet arbre est classé remarquable pour sa rareté botanique à Paris.', com_url_pdf: 'https://capgeo.sig.paris.fr/PdfEtImages/ArbresRemarquables/PDF/116020.pdf' }] : u.includes('peuplement') ? [] : PARIS));
    const d = await loadTrees(frame, box, osmNone);
    const t = d.trees.find((x) => x.id === 'paris:225705')!;
    expect(t.remarkable).toBe(true);
    expect(card(t)).toMatchObject({ link: expect.stringMatching(/116020\.pdf$/), remarks: expect.arrayContaining([expect.stringContaining('rareté botanique')]) });
    expect(d.trees.filter((x) => x.remarkable)).toHaveLength(1);
  });
  it('tells a failure from nothing here and from no register', async () => {
    stub(() => answer('', false));
    const failed = await loadTrees(frame, box, osmNone);
    expect(failed.register.state).toBe('failed');
    expect(failed.missing).toContain('registre des arbres (Ville de Paris)');
    stub(() => answer([]));
    const empty = await loadTrees(frame, box, osmNone);
    expect(empty.register).toMatchObject({ state: 'ok', count: 0 });
    const dijon = await loadTrees(makeFrame(5.042, 47.323), { w: 5.04, s: 47.321, e: 5.044, n: 47.325 }, Promise.resolve({ elements: OSM.elements.slice(1) }));
    expect(dijon.register.state).toBe('uncovered');
    expect(dijon.trees).toHaveLength(1);
    expect(new Set([failed, empty, dijon].map(sourceText)).size).toBe(3);
    expect(sourceText(failed)).toContain('non récupéré');
    expect(sourceText(empty)).toContain('aucun arbre ici');
    expect(sourceText(dijon)).toContain('Aucun registre public connu');
  });
  it('asks again after a failure, not after an answer', async () => {
    const bad = stub(() => answer('[{"idbase":1', true)); // cut in the middle
    expect((await loadTrees(frame, box, osmNone)).register.state).toBe('failed');
    expect(bad).toHaveBeenCalledTimes(3); // trees, years, remarkable trees
    const good = stub(() => answer([]));
    await loadTrees(frame, box, osmNone);
    await loadTrees(frame, box, osmNone);
    expect(good).toHaveBeenCalledTimes(3);
  });
  it('refuses a truncated answer from Lyon', async () => {
    stub(() => answer({ features: [], numberMatched: 12 }));
    const d = await loadTrees(makeFrame(4.844, 45.755), { w: 4.842, s: 45.753, e: 4.846, n: 45.757 }, osmNone);
    expect(d.register).toMatchObject({ state: 'failed', error: 'Métropole de Lyon : réponse incomplète' });
  });
  it('keeps the register when OpenStreetMap fails', async () => {
    stub(() => answer(PARIS));
    const d = await loadTrees(frame, box, Promise.reject(new Error('HTTP 504')));
    expect(d.trees).toHaveLength(3);
    expect(d.missing).toEqual(['arbres (OpenStreetMap)']);
  });
});

describe('species of a site', () => {
  it('says of each fact where it comes from, and what it is worth', () => {
    const [t] = merge(frame, [], readOsm({ elements: [{ type: 'node', id: 1, lat: 48.859, lon: 2.379, tags: { natural: 'tree', species: 'Tilia cordata', height: '12' } }] })).trees;
    const said = card(t, 14).lines.map((l) => `${l.label} : ${l.value} (${l.from})`);
    expect(said).toContain('Hauteur : 14 m (valeur mesurée, IGN LiDAR HD)');
    expect(said).toContain('Hauteur : 12 m (valeur déclarée, OpenStreetMap)');
    expect(said).toContain('Feuillage : caduc (valeur supposée, d’après l’essence)');
  });
  it('says when a girth was worked out from a diameter', () => {
    const tronc = (id: string, r: Record<string, unknown>) => card(merge(frame, [read(id, r)], []).trees[0]).lines.find((l) => l.label === 'Tronc')!.value;
    expect([tronc('nantes', NANTES[0]), tronc('strasbourg', STRASBOURG), tronc('paris', PARIS[1])]).toEqual(['286 cm de tour, calculé d’après le diamètre', '267 cm de tour, calculé d’après le diamètre', '30 cm de tour']);
  });
  it('counts cultivars together, and the unknown last', () => {
    const osm = readOsm({ elements: ["Pyrus calleryana 'Chanticleer'", 'Pyrus calleryana', 'Quercus', '', ''].map((species, i) => ({ type: 'node', id: i + 1, lat: 48.859 + i * 1e-4, lon: 2.379, tags: { natural: 'tree', ...(species && { species }) } })) });
    const { trees } = merge(frame, [], osm);
    expect(essences(trees).map((e) => [e.name, e.latin, e.count])).toEqual([['Poirier de Callery', 'Pyrus calleryana', 2], ['Chêne', 'Quercus', 1], ['Essence non renseignée', null, 2]]);
    expect(summary(trees)).toMatchObject({ total: 5, species: 2, genus: 1, unknown: 2, caduc: 2, foliageUnknown: 3 });
  });
});

describe('protected trees and spaces around the site', () => {
  afterEach(() => vi.unstubAllGlobals());
  const box = { w: 2.376, s: 48.857, e: 2.382, n: 48.861 };
  const sq = (x: number, y: number, m: number) => { const p = (a: number, b: number) => frame.toLonLat([a, b]); return { type: 'Polygon' as const, coordinates: [[p(x, y), p(x + m, y), p(x + m, y + m), p(x, y + m), p(x, y)]] }; };
  const parcel = sq(0, 0, 20);
  // Labels as API Carto gave them for Paris on 27 December 2026.
  const surf = [
    { type: 'Feature', geometry: sq(50, 0, 10), properties: { libelle: 'Espace vert protégé', txt: null, typepsc: '07', stypepsc: '04', gpu_doc_id: 'abc', partition: 'DU_75056' } },
    { type: 'Feature', geometry: sq(10, 10, 40), properties: { libelle: 'Espace libre protégé à végétaliser', txt: null, typepsc: '08', stypepsc: '00', gpu_doc_id: 'abc', partition: 'DU_75056' } },
    { type: 'Feature', geometry: sq(0, 0, 5), properties: { libelle: 'Bâtiment protégé', txt: null, typepsc: '07', stypepsc: '02', gpu_doc_id: 'abc', partition: 'DU_75056' } },
  ];
  const row = { type: 'Feature', geometry: { type: 'LineString', coordinates: [frame.toLonLat([-100, -30]), frame.toLonLat([100, -30])] }, properties: { libelle: 'Alignement d’arbres', txt: null, typepsc: '07', stypepsc: '03', gpu_doc_id: 'abc' } };
  const forgetAll = () => ['surf', 'lin', 'pct'].forEach((l) => cacheDel(`vert2:prescription-${l}:${[box.w, box.s, box.e, box.n].map((v) => v.toFixed(6)).join()}`));
  const stub = (f: (u: string) => unknown[] | null) => vi.stubGlobal('fetch', vi.fn(async (u: string) => { const features = f(String(u)); return { ok: !!features, status: features ? 200 : 503, json: async () => ({ features }) }; }));

  it('keeps the published label and the document, nearest first, and no rule', async () => {
    forgetAll();
    stub((u) => (u.endsWith('surf') ? surf : u.endsWith('lin') ? [row] : []));
    const p = await loadProtections(box, parcel);
    expect(p.failed).toEqual([]);
    expect(p.items.map((x) => [x.label, x.type, x.metres])).toEqual([['Espace libre protégé à végétaliser', '08-00', 0], ['Alignement d’arbres', '07-03', 30], ['Espace vert protégé', '07-04', 30]]);
    expect(p.items[0].link).toBe('https://www.geoportail-urbanisme.gouv.fr/document/by-id/abc');
  });
  it('names the layer that failed, and asks it again', async () => {
    forgetAll();
    stub((u) => (u.endsWith('lin') ? null : []));
    expect(await loadProtections(box, parcel)).toEqual({ items: [], failed: ['lignes'] });
    stub((u) => (u.endsWith('lin') ? [row] : null));
    expect(await loadProtections(box, parcel)).toMatchObject({ items: [{ label: 'Alignement d’arbres' }], failed: [] });
  });
  it('spells an acronym out, a local one in its own document only', () => {
    expect([spelt('EBC'), spelt('EVV', 'DU_200046977'), spelt('EVV', 'DU_75056'), spelt('Espace Boisé Classé (EBC)')]).toEqual(['EBC (espace boisé classé)', 'EVV (espace végétalisé à valoriser)', 'EVV', 'Espace Boisé Classé (EBC)']);
  });
  it('takes an ecological continuity under any type, not type 42 as a whole', () => {
    expect(['Sous-secteur de maintien des constinuités écologiques', 'Continuité écologique', 'Coefficient de biotope par surface'].map((libelle) => isGreen({ libelle, typepsc: '42' }))).toEqual([true, true, false]);
  });
  it('reads type 07 by its label: it also holds buildings', () => {
    expect(['Bâtiment protégé', 'Arbre protégé', 'Espace boisé classé'].map((libelle) => isGreen({ libelle, typepsc: '07' }))).toEqual([false, true, true]);
    expect(isGreen({ libelle: 'Espace boisé classé', typepsc: '01' })).toBe(true);
  });
});
