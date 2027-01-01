/**
 * Accents encoded twice by the service that publishes them: « CafÃ©-bar » for « Café-bar » (protected monuments of Paris,
 * risk maps of some departments). Only the marks of that fault are changed, each on its own: « Ã », « Â », « Å » or « â »
 * followed by characters that no French text puts there. Anything else is left as it was sent.
 */
export function mendAccents(s: string): string {
  return s.replace(/[ÂÃÅ][\u0080-\u00bf]|â\u0080[\u0080-\u00bf]/g, (bad) => new TextDecoder().decode(Uint8Array.from(bad, (c) => c.charCodeAt(0))));
}
