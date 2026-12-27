import { describe, expect, it } from 'vitest';
import { findZoneChapter, zoneCandidates } from './chunk';

/** Zones A and N have one letter: their sectors (Ad, Nl) have no chapter of their own. */
const TEXT = `DISPOSITIONS APPLICABLES À LA ZONE UA
La hauteur est limitée à 12 mètres.
DISPOSITIONS APPLICABLES À LA ZONE A
La zone A comprend les secteurs Ad et Acl1. Dans le secteur Ad, la hauteur est limitée à 9 mètres.
DISPOSITIONS APPLICABLES À LA ZONE AUX
Dans la zone AUX, la hauteur est limitée à 15 mètres.
DISPOSITIONS APPLICABLES À LA ZONE N
Ne sont autorisés que les abris. Dans le secteur Nl, la hauteur est limitée à 6 mètres.
`;

describe('sectors of zones A and N', () => {
  it('come under one letter; "AUc" never comes under "A", nor capitals under "N"', () => {
    expect(zoneCandidates('Ad')).toEqual(['Ad', 'A']);
    expect(zoneCandidates('Acl1')).toEqual(['Acl1', 'Acl', 'Ac', 'A']);
    expect(zoneCandidates('AUc')).toEqual(['AUc', 'AU']);
    expect(zoneCandidates('1AUc')).toEqual(['1AUc', '1AU', '1A']);
    expect(zoneCandidates('NATU')).not.toContain('N');
  });
  it('get the chapter of their zone, which stops at zone AU', () => {
    const ad = findZoneChapter(TEXT, 'Ad');
    expect(ad.matchedCode).toBe('A');
    expect(ad.text).toContain('9 mètres');
    expect(ad.text).not.toContain('15 mètres');
    expect(findZoneChapter(TEXT, 'Acl1').matchedCode).toBe('A');
    expect(findZoneChapter(TEXT, 'Nl').text).toContain('6 mètres');
  });
  it('get nothing when that chapter never speaks of them, "Ne" at the head of a sentence included', () => {
    for (const zone of ['Ah', 'Nj', 'Ne', 'AUc']) {
      const r = findZoneChapter(TEXT, zone);
      expect([zone, r.matchedCode, r.whole]).toEqual([zone, null, true]);
    }
  });
});

describe('Nantes Métropole', () => {
  it('sends 1AUMc to the chapter of zone UM, there only', () => {
    const plum = 'PLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT\nDISPOSITIONS APPLICABLES À LA ZONE UM\nSecteur UMc\nUn recul de 5 mètres.\nDISPOSITIONS APPLICABLES À LA ZONE AU\nLes règles sont identiques à celles de la zone U.';
    expect(findZoneChapter(plum, '1AUMc').matchedCode).toBe('UM');
    expect(findZoneChapter(plum.replace('MÉTROPOLITAIN', 'INTERCOMMUNAL'), '1AUMc').matchedCode).not.toBe('UM');
  });
});
