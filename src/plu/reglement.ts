/**
 * From "Récupérer" to the rules of the open parcel. A download takes seconds and another parcel may be opened
 * meanwhile: the work belongs to the dossier it started with, and stops, saving nothing, when that one is closed.
 */

import { findZoneChapter } from '../kb/chunk';
import { keyDefinitions } from './definitions';
import type { ParcelDossier, ReglementFile } from './fetch';
import { PAGE_BREAK } from './pdfText';
import { isUnreadPsmv, PSMV_MESSAGE } from './psmv';
import { withReadings, READER_VERSION } from './readings';
import { checkRetained } from './reread';
import type { PluRule } from './rules';
import { givesFigures, NO_LOCAL_AI, readFor, withholdFigures } from './unchecked';

/** What the reading needs from the app. */
export interface Desk {
  current(): ParcelDossier | null;
  cachedText(gpuDocId: string): Promise<string | undefined>;
  saveText(gpuDocId: string, text: string): void;
  saveUrl(gpuDocId: string, codeInsee: string, url: string): void;
  fromGpu(gpuDocId: string, file?: ReglementFile): Promise<{ text: string | null; note?: string }>;
  fromUrl(url: string): Promise<{ text: string | null; note?: string }>;
  /** Address in front of a relative link (settings). */
  docBase(): string | undefined;
  /** The text box of the dossier. */
  box(text: string): void;
  say(message: string): void;
  /** The rules of the open dossier changed: keep them and show them. */
  changed(): void;
}

export function reglementReader(desk: Desk) {
  /** Zone chapter last loaded from a document (gives pasted-back text its page numbers). */
  let loaded: { text: string; firstPage?: number } | null = null;

  /** Instant, LLM-free reading of a zone chapter. False when no article was recognised. */
  function read(text: string): boolean {
    const d = desk.current();
    if (!d) return false;
    if (isUnreadPsmv(d)) {
      desk.say(PSMV_MESSAGE);
      return true; // said here: no second message
    }
    // A single pasted article says nothing about the other rules: those stay as chosen.
    const whole = loaded?.text === text;
    const { readings } = readFor(d, text, d.tierA.zoneCode ?? '', whole ? loaded?.firstPage : undefined);
    if (!readings.length) return false;
    // Compare with what was retained from an older reading before replacing it.
    d.rules = withReadings(!givesFigures(d) ? withholdFigures(d.rules) : whole ? checkRetained(d.rules, readings) : d.rules, readings);
    if (whole || !d.rules.some((r) => r.confirmed)) d.readerVersion = READER_VERSION;
    desk.changed();
    desk.box(text);
    return true;
  }

  const gone = (d: ParcelDossier) => desk.current() !== d;

  /** Keep the full text of the document, narrow it to this zone's chapter, and read it. */
  function present(d: ParcelDossier, fullText: string): void {
    if (d.tierA.gpuDocId) desk.saveText(d.tierA.gpuDocId, fullText);
    d.definitions = keyDefinitions(fullText);
    const { zoneCode } = d.tierA;
    const chapter = zoneCode ? findZoneChapter(fullText, zoneCode) : { text: fullText, matchedCode: null, whole: true, firstPage: undefined };
    desk.box(chapter.text);
    loaded = { text: chapter.text, firstPage: chapter.firstPage };
    if (chapter.whole) {
      // Never read rules from the wrong part of the document.
      desk.say(`Chapitre de la zone ${zoneCode ?? ''} introuvable dans ce document. Aucune règle lue. Ouvrez le document et collez le chapitre de votre zone.`);
    } else if (!read(chapter.text)) {
      desk.say(`Chapitre de la zone ${chapter.matchedCode} trouvé, mais aucun article numéroté reconnu.`);
    }
  }

  async function fetchFromGpu(): Promise<void> {
    const d = desk.current();
    if (!d) return;
    if (isUnreadPsmv(d)) return desk.say(PSMV_MESSAGE);
    const { gpuDocId } = d.tierA;
    if (!gpuDocId) return desk.say('Le Géoportail de l’urbanisme n’a pas de document pour cette parcelle : il n’y a pas de règlement à récupérer ici.');
    const cached = await desk.cachedText(gpuDocId);
    if (gone(d)) return;
    if (cached?.includes(PAGE_BREAK)) return present(d, cached);
    desk.box('Récupération depuis le GPU (fichier officiel, quelques secondes)…');
    const src = await desk.fromGpu(gpuDocId, d.reglementFile);
    if (gone(d)) return;
    if (!src.text) {
      desk.box('');
      return desk.say(src.note ?? 'Règlement GPU non récupéré.');
    }
    present(d, src.text);
  }

  async function fetchFromUrl(url?: string): Promise<void> {
    const d = desk.current();
    if (!d) return;
    if (isUnreadPsmv(d)) return desk.say(PSMV_MESSAGE);
    desk.box('Récupération du document…');
    // Parse the PDF once per document: reuse the text kept in the knowledge base.
    const { gpuDocId } = d.tierA;
    const cached = gpuDocId ? await desk.cachedText(gpuDocId) : undefined;
    if (gone(d)) return;
    if (cached?.includes(PAGE_BREAK)) return present(d, cached);
    // No text kept: an address is needed (the pasted one, or the GPU's link).
    let target = url ?? d.tierA.citation.url;
    const base = desk.docBase();
    if (target && base && !/^https?:\/\//i.test(target)) target = `${base.replace(/\/$/, '')}/${target.replace(/^\//, '')}`;
    if (!target) {
      desk.box('');
      return desk.say('Indiquez l’URL du règlement, ou utilisez « Récupérer via le GPU ».');
    }
    const src = await desk.fromUrl(target);
    if (gone(d)) return;
    if (!src.text) {
      desk.box('');
      return desk.say(src.note ?? 'Règlement non récupéré — collez le texte de l’article.');
    }
    if (src.text.length < 3000) {
      // A one-page note pointing elsewhere (e.g. Annecy) is not a règlement: don't keep it.
      desk.box(src.text);
      return desk.say('Ce document est trop court pour être un règlement. Lisez-le : il renvoie sans doute vers un autre site.');
    }
    if (gpuDocId) desk.saveUrl(gpuDocId, d.parcel.codeInsee, target);
    present(d, src.text);
  }

  /** The local model's reading (minutes). `ask` gives null when it could not answer; `open` says if its progress may still be shown. */
  async function extract(ask: (d: ParcelDossier, open: () => boolean) => Promise<PluRule[] | null>): Promise<void> {
    const d = desk.current();
    if (!d) return;
    if (isUnreadPsmv(d)) return desk.say(PSMV_MESSAGE);
    if (!givesFigures(d)) return desk.say(NO_LOCAL_AI);
    const rules = await ask(d, () => !gone(d));
    if (!rules || gone(d)) return;
    // Keep the rules already confirmed, take the newly extracted ones.
    const prev = new Map(d.rules.map((r) => [r.key, r] as const));
    d.rules = rules.map((r) => {
      const p = prev.get(r.key);
      return p?.confirmed ? p : { ...r, readings: p?.readings };
    });
    desk.changed();
  }

  return { read, fetchFromGpu, fetchFromUrl, extract };
}
