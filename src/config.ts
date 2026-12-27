/**
 * User-editable settings — the endpoints and model the studio can input without
 * touching code. Persisted locally (single-user). Merged over sensible defaults.
 *
 *  - Ollama model (the local LLM tag, e.g. Gemma) + base URL
 *  - Basemap tile URL templates (IGN plan / ortho, or the studio's own WMTS/XYZ)
 *  - PLU document base — a prefix used when a règlement link is relative / absent
 */

/**
 * Capacity, programme fit and GO / NO-GO are hidden until they can be trusted: they
 * need conditional rules, plans and the parcel's shape (see plan-pro.md, phase 3).
 */
export const SHOW_CAPACITY: boolean = false;

// IGN Géoplateforme WMTS defaults (keyless). {z}/{x}/{y} are filled by MapLibre.
export const IGN_PLAN_DEFAULT =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  '&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM' +
  '&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
export const IGN_ORTHO_DEFAULT =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM' +
  '&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
export const OSM_DEFAULT = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export interface Settings {
  /** Ollama model tag as shown by `ollama list` (Gemma 4B = `gemma3:4b`). */
  ollamaModel: string;
  /** Ollama server base URL (proxied in dev via /api/ollama). */
  ollamaUrl: string;
  /**
   * Model context window (tokens) for extraction. Window size scales with this:
   * 4096 (CPU-safe, small windows) → 32768 on a GPU (24 GB) to process a whole
   * zone chapter in one pass with a larger, more accurate model.
   */
  ollamaNumCtx: number;
  basemapPlan: string;
  basemapOrtho: string;
  basemapOsm: string;
  /** Optional base URL prepended to relative règlement links from the GPU. */
  pluDocBase: string;
  /** Assistant: address of an OpenAI-compatible server, e.g. `http://192.168.1.20:8000`. Empty = not set up. */
  chatUrl: string;
  /** Assistant: model id exactly as that server lists it, and the server's label for it when it has one. */
  chatModel: string;
  chatModelName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  ollamaModel: 'gemma3:4b',
  ollamaUrl: '/api/ollama',
  ollamaNumCtx: 4096,
  basemapPlan: IGN_PLAN_DEFAULT,
  basemapOrtho: IGN_ORTHO_DEFAULT,
  basemapOsm: OSM_DEFAULT,
  pluDocBase: '',
  chatUrl: '',
  chatModel: '',
  chatModelName: '',
};

const KEY = 'polis.settings';

/** The assistant offered by a shared Polis (server/lab.ts). A person's own address wins. */
let labChat: Pick<Settings, 'chatUrl' | 'chatModel' | 'chatModelName'> | null = null;

export async function askLab(): Promise<void> {
  try {
    const { chat } = (await (await fetch('/api/lab')).json()) as { chat?: { path: string; model: string; name: string } | null };
    if (chat) labChat = { chatUrl: location.origin + chat.path, chatModel: chat.model, chatModelName: chat.name };
  } catch {
    /* not shared: the person sets the assistant up */
  }
}

export function getSettings(): Settings {
  const s = savedSettings();
  return labChat && !s.chatUrl.trim() ? { ...s, ...labChat } : s;
}

function savedSettings(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...savedSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — settings apply for this session only */
  }
  return next;
}

/** Kept apart from the settings, so that nothing listing or exporting them can carry the key. */
const CHAT_KEY = 'polis.chatKey';

export function getChatKey(): string {
  try {
    return localStorage.getItem(CHAT_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveChatKey(key: string): void {
  try {
    if (key) localStorage.setItem(CHAT_KEY, key);
    else localStorage.removeItem(CHAT_KEY);
  } catch {
    /* ignore */
  }
}

export function resetSettings(): void {
  try {
    localStorage.removeItem(CHAT_KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
