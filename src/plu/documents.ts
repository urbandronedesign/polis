/**
 * Règlement retrieval. The GPU gives a link to the applicable document; many are
 * PDFs whose text we can't reliably parse in the browser (OCR is a later add per
 * plan.md). So this is best-effort: fetch text/HTML when we can, otherwise return
 * null and let the UI ask the architect to paste the article text — which still
 * flows through the same grounded extraction + validator.
 */

export interface ReglementSource {
  text: string | null;
  url?: string;
  note?: string;
}

/** Best-effort fetch of the règlement as plain text. PDFs return null (paste). */
export async function fetchReglementText(url: string | undefined): Promise<ReglementSource> {
  if (!url) return { text: null, note: 'Aucun lien de règlement fourni par le GPU.' };
  try {
    const res = await fetch(url);
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok) return { text: null, url, note: `Document inaccessible (${res.status}).` };
    if (ctype.includes('pdf')) {
      return { text: null, url, note: 'Document PDF — collez l’article concerné pour l’extraction.' };
    }
    const raw = await res.text();
    // Strip HTML tags if we got a web page.
    const text = ctype.includes('html') ? stripHtml(raw) : raw;
    return { text: text.trim() || null, url };
  } catch {
    return { text: null, url, note: 'Récupération impossible (CORS/PDF) — collez le texte de l’article.' };
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}
