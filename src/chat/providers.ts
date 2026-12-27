/**
 * Who answers in the chat bar: the choice, where the conversation goes, and the person's agreement
 * before anything leaves for the internet. Keys and addresses are not here (server/assistant.ts).
 */

import { getSettings, labOffers, saveSettings, type ChatProvider } from '../config';
import type { AssistantState, SlotState } from '../../server/assistant';
import { isAssumedLocal, whereOf, type Where } from './address';
import { claude } from './anthropic';
import { LlmError, openAi, request, type Model, type Provider } from './llm';
import { ollama } from './ollamaChat';

export const NAMES: Record<ChatProvider, string> = {
  ollama: 'Ollama', server: 'Serveur de l’école ou de ce PC', anthropic: 'Claude (clé API)', cloud: 'Autre service internet', lab: 'Assistant du labo',
};
/** Asked for by default: Anthropic's own default, never a cheaper one behind the person's back. */
export const CLAUDE_DEFAULT = 'claude-opus-5-6';

const ollamaBase = () => {
  const u = getSettings().ollamaUrl.trim().replace(/\/+$/, '') || '/api/ollama';
  return u.startsWith('/') ? u : URL.canParse(u) ? u : '/api/ollama';
};

export function providerOf(p: ChatProvider): Provider {
  switch (p) {
    case 'ollama': return ollama(ollamaBase());
    case 'lab': return openAi('/api/llm/v1');
    case 'server': return openAi('/api/assistant/server');
    case 'anthropic': return claude('/api/assistant/anthropic');
    case 'cloud': return openAi('/api/assistant/cloud', true);
  }
}

let state: AssistantState | null = null;
export async function refresh(): Promise<AssistantState> {
  state = (await (await request('/api/assistant', {})).json()) as AssistantState;
  return state;
}
export const known = (): AssistantState | null => state;

export async function saveSlot(slot: 'server' | 'anthropic' | 'cloud', entry: { url?: string; key?: string } | null): Promise<AssistantState> {
  state = (await (await request(`/api/assistant/${slot}`, entry ? { method: 'PUT', body: JSON.stringify(entry) } : { method: 'DELETE' })).json()) as AssistantState;
  return state;
}

/** Who can be chosen now. Ollama is always offered: it may be started later. */
export function available(): ChatProvider[] {
  if (state?.lab) return [...(labOffers() ? ['lab' as const] : []), 'ollama'];
  return ['ollama', ...(['server', 'anthropic', 'cloud'] as const).filter((s) => state?.slots[s].set)];
}

export interface Choice {
  provider: ChatProvider;
  model: string;
  name: string;
  where: Where;
  /** As written in the dock. */
  goes: string;
  /** On the internet: agreed to once, counted, limited. */
  cloud: boolean;
  /** What the agreement is for. A new address asks again. */
  who: string;
  /** Who receives the conversation: another value must not get what was said before without a word. */
  to: string;
}

export function choice(): Choice | null {
  const s = getSettings();
  if (!s.chatProvider || !s.chatModel.trim()) return null;
  return describe(s.chatProvider, s.chatModel, s.chatModelName || s.chatModel, s.chatRemote === '' ? undefined : s.chatRemote === 'yes');
}

/** Ollama can give the same name to another model, on the internet this time: asked again before each question. */
export async function checked(c: Choice): Promise<Choice> {
  if (c.provider !== 'ollama') return c;
  const m = (await providerOf('ollama').models(AbortSignal.timeout(10_000))).find((x) => x.id === c.model);
  if (!m) throw new LlmError('model', `Le modèle ${c.name} n’est plus dans Ollama. Choisissez-en un autre.`);
  const now = describe('ollama', m.id, m.name, m.remote);
  if (now.where !== c.where) choose('ollama', m);
  return now;
}

/** `remote`: for Ollama's models, what its list says; undefined = it did not say. */
export function describe(provider: ChatProvider, model: string, name: string, remote?: boolean, now = state): Choice {
  const slot: SlotState | null = provider === 'server' || provider === 'cloud' || provider === 'anthropic' ? now?.slots[provider] ?? null : null;
  const host = slot?.url ? new URL(slot.url).host : '';
  const base = ollamaBase();
  let where: Where;
  let who: string = provider;
  if (provider === 'ollama') {
    where = remote !== false ? 'internet' : base.startsWith('/') ? (now?.lab ? 'host' : 'here') : whereOf(base);
    who = where === 'internet' ? 'Ollama Cloud' : 'Ollama';
  } else if (provider === 'lab') where = 'school';
  else if (provider === 'anthropic') [where, who] = ['internet', 'Anthropic'];
  else {
    where = slot?.where ?? (provider === 'server' ? 'school' : 'internet');
    who = where === 'internet' ? host : provider;
  }
  // What a program of this computer does with what it receives, Polis cannot see: LiteLLM, for one, passes it on.
  const goes = where === 'here' ? (provider === 'ollama' ? 'sur cet ordinateur' : 'programme de cet ordinateur') : where === 'host' ? 'ordinateur qui partage Polis'
    : where === 'school' ? (slot?.url && isAssumedLocal(slot.url) ? `adresse supposée locale : ${host}` : 'serveur de l’école') : `internet : ${who}`;
  return { provider, model, name, where, goes, cloud: where === 'internet', who, to: `${provider} ${where} ${slot?.url || who}` };
}

export function choose(provider: ChatProvider, m: Model | { id: string; name: string }): void {
  saveSettings({ chatProvider: provider, chatModel: m.id, chatModelName: m.name === m.id ? '' : m.name, chatRemote: !('remote' in m) || m.remote === undefined ? '' : m.remote ? 'yes' : 'no' });
  window.dispatchEvent(new Event('polis:settings'));
}

// --- what this browser remembers (no secret) ------------------------------------

const stored = <T>(key: string, empty: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? empty;
  } catch {
    return empty;
  }
};
const store = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch { /* asked again next time */ }
};

const AGREED = 'polis.chatAgreed';
export const agreed = (c: Choice): boolean => !c.cloud || stored<string[]>(AGREED, []).includes(c.who);
export const agree = (c: Choice): void => store(AGREED, [...new Set([...stored<string[]>(AGREED, []), c.who])]);

/** Whether a model can call tools: said by its server, or seen when it was tried. */
const TOOLS = 'polis.chatTools';
const id = (p: ChatProvider, model: string) => `${p === 'server' || p === 'cloud' ? state?.slots[p].url ?? p : p}|${model}`;
export const toolsOf = (p: ChatProvider, m: { id: string; tools?: boolean }): boolean | undefined => m.tools ?? stored<Record<string, boolean>>(TOOLS, {})[id(p, m.id)];
export const learnTools = (p: ChatProvider, model: string, can: boolean): void => store(TOOLS, { ...stored<Record<string, boolean>>(TOOLS, {}), [id(p, model)]: can });

// --- settings of earlier versions ---------------------------------------------------

/** The address and the key used to be readable in the browser: they move to the encrypted store, once. */
export async function moveOldSettings(): Promise<void> {
  const KEY = 'polis.chatKey';
  const all = stored<Record<string, unknown> | null>('polis.settings', null);
  const url = typeof all?.chatUrl === 'string' ? all.chatUrl.trim() : '';
  const key = localStorage.getItem(KEY) ?? '';
  if (!all || !('chatUrl' in all)) {
    if (key) localStorage.removeItem(KEY); // a key without an address opens nothing
    return;
  }
  if (state?.lab) return; // stays until this browser opens a Polis of its own
  if (url && !state?.slots.server.set) {
    try {
      await saveSlot('server', { url, ...(key ? { key } : {}) });
    } catch (e) {
      if (!(e instanceof LlmError) || e.kind !== 'config') return; // tried again next time
    }
  }
  const { chatUrl: _, ...rest } = all;
  if (url && !rest.chatProvider && rest.chatModel) rest.chatProvider = 'server';
  store('polis.settings', rest);
  localStorage.removeItem(KEY);
}

