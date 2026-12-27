/** Reading the règlement of Nantes Métropole's PLUm (DU_244400404). What it says about itself, nothing about a parcel. */

/** Printed on every page of the règlement. */
export const isPlum = (text: string) => /PLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT/.test(text);

/** Printed on every page of the règlement of its old centre: another document, whose zone is also called US. */
export const isNantesPsmv = (text: string) => /PSMV Nantes - Règlement/.test(text);

/**
 * "Les règles applicables aux secteurs de la zone 1AU sont identiques à celles des zones ou secteurs de la zone U
 * concernés" (2e partie, 2.1, p. 106): for zone 1AUMc, read zone UMc.
 */
export const plumRulesZone = (zoneCode: string): string => zoneCode.replace(/^1AU(?=[A-Z])/, 'U');

/**
 * The 3e partie (heritage, p. 123) numbers its articles like the zones': read as the end of the last zone, its rules
 * would look like rules of zone N. It applies to listed buildings and sub-sectors only.
 */
export function withoutPlumHeritage(chapter: string): string {
  const at = isPlum(chapter) ? chapter.search(/3E PARTIE RÈGLES APPLICABLES/) : -1;
  return at > 0 ? chapter.slice(0, chapter.lastIndexOf('\f', at) + 1 || at) : chapter;
}
