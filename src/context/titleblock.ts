/**
 * The title block the student types, on the maps (Planches) and on the drawings of the volume: typed once, used on both.
 * Kept until the page is reloaded. Empty stays empty.
 */

export const titleBlock = { title: '', author: '', group: '' };
export const TITLE_FIELDS: [keyof typeof titleBlock, string][] = [['title', 'Titre'], ['author', 'Auteur'], ['group', 'Groupe, date']];
/** Said on the document when a field is typed, so that other fields on screen follow. */
export const TITLE_EVENT = 'polis:title-block';

export function setTitleBlock(key: keyof typeof titleBlock, value: string): void {
  titleBlock[key] = value;
  document.dispatchEvent(new Event(TITLE_EVENT));
}
