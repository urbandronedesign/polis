/**
 * Who answers in the chat bar: the choice, where the conversation goes, and the person's agreement
 * before anything leaves for the internet. Keys and addresses are not here (server/assistant.ts).
 */

import { getSettings, labOffers, saveSettings, type ChatProvider } from '../config';
import type { AssistantState, SlotState } from '../../server/assistant';
import { isAssumedLocal, whereOf, type Where } from './address';
import { claude } from './anthropic';
import type { Ability } from './files/model';
import { LlmError, openAi, request, type Model, type Provider } from './llm';
import { ollama } from './ollamaChat';
import { AGREED } from './share';

export const NAMES: Record<ChatProvider, string> = {
  ollama: 'Ollama', server: 'Serveur de l’école ou de ce PC', anthropic: 'Claude (clé API)', cloud: 'Autre service internet', lab: 'Assistant du labo',
};
/** Asked for by default: Anthropic's own default, never a cheaper one behind the person's back. */
export const CLAUDE_DEFAULT = 'claude-opus-5-6';

const ollamaBase = () => {
  const u = getSettings().ollamaUrl.trim().replace(/\/+$/, '') || '/api/ollama';
  return u.startsWith('/') ? u : URL.canParse(u) ? u : '/api/ollama';
};

/** `address`: as shown to the person when something is sent (`Choice.address`). */
export function providerOf(p: ChatProvider, address = p === 'server' || p === 'cloud' ? state?.slots[p].url : undefined): Provider {
  switch (p) {
    case 'ollama': return ollama(ollamaBase());
    case 'lab': return openAi('/api/llm/v1');
    case 'server': return openAi('/api/assistant/server', false, address);
    case 'anthropic': return claude('/api/assistant/anthropic');
    case 'cloud': return openAi('/api/assistant/cloud', true, address);
  }
}

let state: AssistantState | null = null;
export async function refresh(): Promise<AssistantState> {
  state = (await (await request('/api/assistant', {})).json()) as AssistantState;
  return state;
}
export const known = (): AssistantState | null => state;

/** Written at each change of an address or a key, never what it is: the other tabs hear it (`storage`) and look again. */
export const TOLD = 'polis.assistantAt';
export async function saveSlot(slot: 'server' | 'anthropic' | 'cloud', entry: { url?: string; key?: string } | null): Promise<AssistantState> {
  state = (await (await request(`/api/assistant/${slot}`, entry ? { method: 'PUT', body: JSON.stringify(entry) } : { method: 'DELETE' })).json()) as AssistantState;
  store(TOLD, Date.now());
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
  /** Address of the server, when it can be changed in the settings. */
  address?: string;
  /** Who receives the conversation: another value must not get what was said before without a word. */
  to: string;
}

export function choice(): Choice | null {
  const s = getSettings();
  if (!s.chatProvider || !s.chatModel.trim()) return null;
  return describe(s.chatProvider, s.chatModel, s.chatModelName || s.chatModel, s.chatRemote === '' ? undefined : s.chatRemote === 'yes');
}

/**
 * Asked again before each question: the address may have been changed in another window, and Ollama can give the
 * same name to another model, on the internet this time.
 */
export async function checked(c: Choice): Promise<Choice> {
  if (c.provider !== 'ollama') {
    const s = await refresh();
    const now = describe(c.provider, c.model, c.name);
    if (c.provider !== 'lab' && !s.slots[c.provider].set) throw new LlmError('config', 'Ce serveur n’est plus réglé. Ouvrez les Réglages.');
    return now;
  }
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
  let at = '';
  if (provider === 'ollama') {
    where = remote !== false ? 'internet' : base.startsWith('/') ? (now?.lab ? 'host' : 'here') : whereOf(base);
    who = where === 'internet' ? 'Ollama Cloud' : 'Ollama';
    at = base;
  } else if (provider === 'lab') where = 'school';
  else if (provider === 'anthropic') [where, who] = ['internet', 'Anthropic'];
  else {
    where = slot?.where ?? (provider === 'server' ? 'school' : 'internet');
    who = where === 'internet' ? host : provider;
  }
  // What a program of this computer does with what it receives, Polis cannot see: LiteLLM, for one, passes it on.
  const goes = where === 'here' ? (provider === 'ollama' ? 'sur cet ordinateur' : 'programme de cet ordinateur') : where === 'host' ? 'ordinateur qui partage Polis'
    : where === 'school' ? (slot?.url && isAssumedLocal(slot.url) ? `adresse supposée locale : ${host}` : 'serveur de l’école') : `internet : ${who}`;
  return { provider, model, name, where, goes, cloud: where === 'internet', who, ...(slot?.url ? { address: slot.url } : {}), to: `${provider} ${where} ${slot?.url || (at.startsWith('/') ? '' : at) || who}` };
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

/** Joined files are agreed to apart: who agreed to send questions was told nothing of them. */
const FILES = ' + fichiers';
export const agreed = (c: Choice, files = false): boolean => !c.cloud || (stored<string[]>(AGREED, []).includes(c.who) && (!files || stored<string[]>(AGREED, []).includes(c.who + FILES)));
export const agree = (c: Choice, files = false): void => store(AGREED, [...new Set([...stored<string[]>(AGREED, []), c.who, ...(files ? [c.who + FILES] : [])])]);

/** Whether a model can call tools: said by its server, or seen when it was tried. */
const TOOLS = 'polis.chatTools';
const id = (p: ChatProvider, model: string) => `${p === 'server' || p === 'cloud' ? state?.slots[p].url ?? p : p}|${model}`;
export const toolsOf = (p: ChatProvider, m: { id: string; tools?: boolean }): boolean | undefined => m.tools ?? stored<Record<string, boolean>>(TOOLS, {})[id(p, m.id)];
export const learnTools = (p: ChatProvider, model: string, can: boolean): void => store(TOOLS, { ...stored<Record<string, boolean>>(TOOLS, {}), [id(p, model)]: can });

/** Whether a model sees images: the same way. */
const SEES = 'polis.chatSees';
/** Seen not to see, until the page is loaded again: a server that was busy or badly started must not mark a model for good. */
const blindNow = new Set<string>();
export const learnSees = (p: ChatProvider, model: string, can: boolean): void => {
  if (can) store(SEES, { ...stored<Record<string, boolean>>(SEES, {}), [id(p, model)]: true });
  else blindNow.add(id(p, model));
};
/** « Vérifier de nouveau » : only where a test decided; what a server says of itself is not tested. */
export const wasTested = (c: Choice): boolean => blindNow.has(id(c.provider, c.model));
export const testAgain = (c: Choice): void => void blindNow.delete(id(c.provider, c.model));
/** What files a model can take, from its server, else from what was seen. */
export async function abilityOf(c: Choice, signal: AbortSignal): Promise<Ability> {
  const a = await providerOf(c.provider, c.address).about(c.model, signal);
  const me = id(c.provider, c.model);
  return { ...a, vision: a.vision ?? (stored<Record<string, boolean>>(SEES, {})[me] === true ? true : blindNow.has(me) ? false : undefined) };
}

/** Said before anything is sent, in the words of the place. */
export function filesGo(c: Choice | null, one: boolean): string {
  const go = one ? 'ce fichier part' : 'ces fichiers partent';
  if (!c) return 'Rien n’est envoyé avant que vous ne choisissiez un modèle.';
  if (c.where === 'here') return c.provider === 'ollama' ? `À l’envoi, ${one ? 'ce fichier reste' : 'ces fichiers restent'} sur cet ordinateur (Ollama).` : `À l’envoi, ${go} vers un programme de cet ordinateur. Polis ne voit pas s’il les transmet ailleurs.`;
  if (c.where === 'host') return `À l’envoi, ${go} vers l’ordinateur qui partage Polis.`;
  if (c.where === 'school') return `À l’envoi, ${go} vers ${c.goes === 'serveur de l’école' ? 'le serveur de l’école' : `une ${c.goes}`}.`;
  return `À l’envoi, ${go} sur internet, chez ${c.who}.`;
}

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

