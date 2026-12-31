/**
 * « aller_a » shows another step, which closes the volume workshop. The volumes are saved, but an outline begun
 * and not closed is lost: the person decides, whoever asks (the chat, or Claude from its own program).
 */

import type { WorkshopHandle } from '../volume/handle';
import { fromOutside } from './bridge';
import { mayShare, OUTSIDE } from './share';
import { DEFS, type ToolDef } from './tooldefs';
import type { AppContext, Proposal } from './tools';

/**
 * « rediger_conclusion » can start a request, paid for on some services. The person's own question is enough for
 * that, not a document they joined, nor a program outside: the window then opens, and the button there is theirs.
 */
export const draftsOnlyIf = (theirs: () => boolean, open: AppContext['document']): AppContext['document'] => open && ((tab, write) => open(tab, write && theirs()));

/** `unfinished`: when the workshop says that nothing is begun, there is nothing to ask. */
type Open = (WorkshopHandle & { unfinished?: () => boolean }) | null;

/** Also stops the student's own words from going to a program outside before the person allowed it in the settings. */
export const keepsDrawing = (workshop: () => Open, approve: (p: Proposal, signal: AbortSignal) => Promise<boolean>) =>
  async (name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<string | null> => {
    if ((DEFS as Record<string, ToolDef>)[name]?.personal && fromOutside(signal) && !mayShare(OUTSIDE)) {
      return 'Pas transmis : la personne n’a pas autorisé Claude à lire son relevé et sa synthèse. Elle peut le faire dans Polis : Réglages, « Connecter Claude ». Continuez sans, et n’insistez pas.';
    }
    const w = name === 'aller_a' && args.etape !== 'volume' && args.etape !== 'etudes' ? workshop() : null;
    if (!w || w.unfinished?.() === false) return null;
    const yes = await approve({ title: 'Quitter l’atelier volume', details: ['Vos volumes sont enregistrés', 'Un tracé commencé et non terminé serait perdu'] }, signal);
    return yes ? null : 'La personne reste dans l’atelier volume. Rien n’a changé. Ne reproposez pas la même action.';
  };
