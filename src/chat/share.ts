/**
 * The student's own words (field notes, synthesis) leave this computer or the school's network only once the person has
 * agreed to it, place by place. The agreement given for the questions did not name them. No secret here, and no import.
 */

/** Claude's own program, through MCP (bridge.ts): agreed to in the settings, because no card is shown for a reading. */
export const OUTSIDE = 'claude internet mcp';
const KEY = 'polis.studentAgreed';
/** The agreement for the questions, what they read (brief, drawing) and the joined files: providers.ts, and the conclusion. */
export const AGREED = 'polis.chatAgreed';
const NEAR = ['here', 'host', 'school'];

const agreed = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
/** `to`: `Choice.to` (providers.ts), « provider where address ». Anything that is not known to be near asks. */
export const mayShare = (to: string): boolean => NEAR.includes(to.split(' ')[1]) || agreed().includes(to);
export function share(to: string, yes = true): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...agreed().filter((x) => x !== to), ...(yes ? [to] : [])]));
  } catch { /* asked again next time */ }
}
/** Another person or project: the next student has not agreed to anything, neither for the notes nor for the questions, the brief and the files. */
export function forgetShares(): void {
  try { for (const k of [KEY, AGREED]) localStorage.removeItem(k); } catch { /* nothing was kept */ }
}
/** Said on the card, before the first time. */
export const goesOut = (to: string): string =>
  `vos notes de terrain et votre synthèse partent sur internet, vers ${to.split(' ').slice(2).join(' ') || 'ce service'}. Le nom des auteurs est retiré. Les notes sans accord ou « à ne pas partager » restent ici. Vérifiez qu’aucun autre nom n’y est écrit.`;
