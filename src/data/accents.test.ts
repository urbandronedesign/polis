import { describe, expect, it } from 'vitest';
import { prescriptionLabel, servitudeLabel } from './apicarto';
import { mendAccents } from './accents';

/** As the faulty services do it. */
const twice = (s: string) => String.fromCharCode(...new TextEncoder().encode(s));

describe('accents encoded twice', () => {
  it('come back, capitals, ligatures and quotes included', () => {
    for (const s of ['Café-bar', 'Hôtel de Mortagne (ancien)', 'À l’Étoile', 'Sacré-Cœur', 'n° 12 « ça »']) expect(mendAccents(twice(s))).toBe(s);
  });
  it('beside accents that were right', () => expect(mendAccents(`Périmètre · ${twice('Café')} · l’église`)).toBe('Périmètre · Café · l’église'));
  it('text that was right is not touched', () => {
    for (const s of ['Château', 'SÃO PAULO', 'Ålesund', 'dit « café »\u00a0: à\u00a0«\u00a0lire', 'pâté', 'Â', '']) expect(mendAccents(s)).toBe(s);
  });
  it('in the names the Géoportail gives', () => {
    expect(servitudeLabel({ suptype: 'ac1', nomsuplitt: twice('Hôtel_de Mortagne'), typeass: 'Périmètre des abords' })).toBe('AC1 · Hôtel de Mortagne · Périmètre des abords');
    expect(prescriptionLabel({ libelle: twice('Espace boisé'), txt: twice('protégé') })).toBe('Espace boisé (protégé)');
  });
});
