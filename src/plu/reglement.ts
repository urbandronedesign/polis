/**
 * From "Récupérer" to the rules of the open parcel. One way in: the GPU's own file, narrowed to the chapter of the parcel's
 * zone. No text that a person pastes, and no other address, is ever read for a figure. A download takes seconds and another
 * parcel may be opened meanwhile: the work belongs to the dossier it started with, and stops, saving nothing, when that one
 * is closed.
 */

import { findZoneChapter } from '../kb/chunk';
import { keyDefinitions } from './definitions';
import type { ParcelDossier, ReglementFile } from './fetch';
import { PAGE_BREAK } from './pdfText';
import { isUnreadPsmv, PSMV_MESSAGE } from './psmv';
import { readZone } from './reread';
import { findPassage, type Passage } from './typed';

/** What the reading needs from the app. */
export interface Desk {
  current(): ParcelDossier | null;
  /** The text kept for this document, only when it is known to come from the GPU's own file. */
  cachedText(gpuDocId: string): Promise<string | undefined>;
  /** Only ever a text from the GPU's own file. */
  saveText(gpuDocId: string, text: string): void;
  fromGpu(gpuDocId: string, file?: ReglementFile): Promise<{ text: string | null; note?: string; scanned?: number }>;
  /** The document is scanned: this many pages, and no text on any. */
  saveScan?(gpuDocId: string, pages: number): void;
  say(message: string): void;
  /** The rules of the open dossier changed: keep them and show them. */
  changed(): void;
}

export const FETCH_FIRST = 'Récupérez d’abord le règlement : cliquez « Récupérer via le GPU ».';
const NO_CHAPTER = (zone: string | null) => `Chapitre de la zone ${zone ?? ''} introuvable dans ce document. Aucune règle lue. Ouvrez le document pour lire les règles de votre zone.`;

export function reglementReader(desk: Desk) {
  const gone = (d: ParcelDossier) => desk.current() !== d;
  const official = async (d: ParcelDossier): Promise<string | undefined> => {
    const text = d.tierA.gpuDocId ? await desk.cachedText(d.tierA.gpuDocId) : undefined;
    return text?.includes(PAGE_BREAK) ? text : undefined;
  };

  /** Keep the full text of the document, and read the chapter of this zone. */
  function present(d: ParcelDossier, fullText: string): void {
    desk.saveText(d.tierA.gpuDocId!, fullText);
    d.definitions = keyDefinitions(fullText);
    const { zoneCode } = d.tierA;
    // Never read rules from the wrong part of the document.
    if (!zoneCode || findZoneChapter(fullText, zoneCode).whole) return desk.say(NO_CHAPTER(zoneCode));
    const read = readZone(d, d.rules, fullText);
    if (!read) return desk.say(`Chapitre de la zone ${zoneCode} trouvé, mais aucun article numéroté reconnu.`);
    d.rules = read.rules;
    d.readerVersion = read.readerVersion;
    desk.changed();
  }

  async function fetchFromGpu(): Promise<void> {
    const d = desk.current();
    if (!d) return;
    if (isUnreadPsmv(d)) return desk.say(PSMV_MESSAGE);
    const { gpuDocId } = d.tierA;
    if (!gpuDocId) return desk.say('Le Géoportail de l’urbanisme n’a pas de document pour cette parcelle : il n’y a pas de règlement à récupérer ici.');
    const cached = await official(d);
    if (gone(d)) return;
    if (cached) return present(d, cached);
    const src = await desk.fromGpu(gpuDocId, d.reglementFile);
    if (gone(d)) return;
    if (!src.text) {
      if (src.scanned) desk.saveScan?.(gpuDocId, src.scanned);
      return desk.say(src.note ?? 'Règlement GPU non récupéré.');
    }
    present(d, src.text);
  }

  /** Where these words stand in the official document. Says where to look, reads nothing. */
  async function find(words: string): Promise<Passage | string> {
    const d = desk.current();
    const text = d && (await official(d));
    return text ? findPassage(text, d.tierA.zoneCode ?? '', words) : FETCH_FIRST;
  }

  return { fetchFromGpu, find };
}
