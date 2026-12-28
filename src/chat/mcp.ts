/**
 * The Polis tools, ready to be called: arguments checked, result cut to a size a small model can hold,
 * errors turned into words. Used by the chat, and by the page when Claude asks through MCP
 * (server/mcp.ts): both get exactly the same tools, checks and clicks.
 *
 * There is no protocol here. The chat and its tools live in the same page, so nothing is gained by
 * speaking MCP between them; the real MCP server, for other programs, is in server/mcp.ts.
 */

import { badArguments } from './tooldefs';
import { ToolError, type ChatSource, type PolisTool } from './tools';
import type { LlmTool } from './llm';

export interface CallResult { text: string; failed: boolean; sources: ChatSource[] }

/** What the conversation loop needs from any set of tools. */
export interface ToolHost {
  /** `shows`, `notes` and `personal`: as in tooldefs.ts. */
  tools: { title: string; action: boolean; shows?: boolean; notes?: boolean; personal?: boolean; spec: LlmTool }[];
  call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<CallResult>;
}

/** Enough for a small context window; the tools already cap their lists below this. */
const MAX_RESULT = 14_000;

/**
 * An address as a person reads it. What shows nothing, or looks like another letter, could carry words out of a
 * document unseen: only plain letters, figures and the marks of an address stay.
 */
export const plainAddress = (s: string): string => s.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u206f\ufeff]/g, '').replace(/[^\p{Script=Latin}0-9,.'’()&°/-]+/gu, ' ').trim();
/** The arguments that a tool really gets: the ones shown to the person. */
export const cleanArgs = (name: string, args: Record<string, unknown>): Record<string, unknown> =>
  name === 'chercher_adresse' && typeof args.adresse === 'string' ? { ...args, adresse: plainAddress(args.adresse) } : args;

/** What a tool sends to an outside service, for the person to see. The other tools send nothing. */
export const sentOut = (name: string, args: Record<string, unknown>): string =>
  name === 'chercher_adresse' && typeof args.adresse === 'string' ? `texte envoyé à l’IGN : « ${plainAddress(args.adresse)} »` : '';

/** Site data has its source beside it, not in it: a model only gets text, so it is written out, or it would invent one. */
export function withSources(r: { text: string; sources: { kind: string; label: string; url?: string; status?: string }[] }): string {
  const lines = r.sources.filter((s) => s.kind === 'donnee').map((s) => [s.label, s.status, s.url].filter(Boolean).join(' · '));
  return lines.length ? `${r.text}\n\nSources :\n${[...new Set(lines)].map((l) => `- ${l}`).join('\n')}` : r.text;
}

/**
 * `before`: asked before a tool runs, once its arguments are checked. What it answers is a refusal, for the model.
 */
export async function connectPolis(tools: PolisTool[], before?: (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<string | null>): Promise<ToolHost> {
  const failed = (text: string): CallResult => ({ text, failed: true, sources: [] });
  return {
    tools: tools.map((t) => ({
      title: t.title, action: t.action, ...(t.shows ? { shows: true } : {}), ...(t.notes ? { notes: true } : {}), ...(t.personal ? { personal: true } : {}),
      spec: { type: 'function', function: { name: t.name, description: t.description, parameters: t.input } },
    })),
    async call(name, given, signal) {
      const args = cleanArgs(name, given);
      const t = tools.find((x) => x.name === name);
      if (!t) return failed(`Outil inconnu : ${name}.`);
      const bad = badArguments(t.input, args);
      if (bad) return failed(`Arguments refusés : ${bad}.`);
      const no = await before?.(name, args, signal);
      if (no) return failed(no);
      try {
        const { data, sources = [] } = await t.run(args, signal);
        const text = JSON.stringify(data);
        return { text: text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)} […coupé : précisez la demande]` : text, failed: false, sources };
      } catch (e) {
        // Our own refusals are written for the model; anything else stays vague and shows in the console.
        if (!(e instanceof ToolError)) console.error(`Outil ${name}`, e);
        return failed(e instanceof ToolError ? e.message : 'L’outil a échoué : donnée non récupérée.');
      }
    },
  };
}
