/**
 * Settings modal — where the studio inputs endpoints (basemap tiles, PLU document
 * base) and the local LLM model, without touching code. Saving persists to
 * localStorage and reloads so the map re-initialises with the new tile sources.
 */

import { el } from './dom';
import { getChatKey, getSettings, saveChatKey, saveSettings, resetSettings, DEFAULT_SETTINGS, type Settings } from '../config';
import { baseUrl, isPrivateAddress, listModels as listChatModels, type Model } from '../chat/llm';
import { clearKey, moveOldKey, readKey, saveKey } from '../realistic/key';
import { limit, setLimit, usageText } from '../realistic/quota';
import { kb } from '../kb/store';
import { downloadJson } from '../report/export';
import { listModels } from '../llm/ollama';
import type { KbExport } from '../kb/types';

function field(label: string, value: string, hint: string, key: keyof Settings, store: Partial<Settings>): HTMLElement {
  const input = el('input', {
    id: `set-${key}`,
    class: 'inp',
    type: 'text',
    value,
    oninput: (e) => {
      store[key] = (e.target as HTMLInputElement).value as never;
    },
  });
  return el('div', { class: 'field' },
    el('label', { for: `set-${key}` }, label),
    input,
    hint ? el('div', { class: 'srcline' }, hint) : null);
}

function numField(label: string, value: number, hint: string, key: keyof Settings, store: Partial<Settings>): HTMLElement {
  const input = el('input', {
    id: `set-${key}`,
    class: 'inp',
    type: 'number',
    value: String(value),
    oninput: (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(v)) store[key] = v as never;
    },
  });
  return el('div', { class: 'field' },
    el('label', { for: `set-${key}` }, label),
    input,
    hint ? el('div', { class: 'srcline' }, hint) : null);
}

/**
 * Model picker — an input backed by a datalist of *installed* Ollama models, so
 * the studio chooses the model it actually has (e.g. gemma3:4b) rather than
 * typing a tag. Falls back to free text when Ollama is offline, and shows live
 * status. Choosing a model that isn't installed yet still works (pull it later).
 */
function modelField(current: Settings, draft: Partial<Settings>): HTMLElement {
  const listId = 'ollama-models';
  const datalist = el('datalist', { id: listId }) as HTMLDataListElement;
  const input = el('input', {
    id: 'set-ollamaModel',
    class: 'inp',
    type: 'text',
    value: current.ollamaModel,
    list: listId,
    placeholder: 'gemma3:4b',
    oninput: (e) => {
      draft.ollamaModel = (e.target as HTMLInputElement).value;
    },
  });
  const status = el('div', { class: 'srcline' }, 'Ollama : vérification…');

  void listModels().then((models) => {
    if (models.length) {
      for (const m of models) datalist.append(el('option', { value: m }));
      status.textContent = `Ollama en ligne — ${models.length} modèle(s) : ${models.join(', ')}. Choisissez-en un.`;
    } else {
      status.textContent =
        'Ollama hors ligne ou aucun modèle. Lancez le serveur puis `ollama pull gemma3:4b` ' +
        '(Gemma 4B). Vous pouvez saisir le tag ici en attendant.';
    }
  });

  return el('div', { class: 'field' },
    el('label', {}, 'Modèle'),
    input,
    datalist,
    status);
}

/** The assistant's server: any OpenAI-compatible one. Nothing is contacted before the button is clicked. */
function chatSection(current: Settings, draft: Partial<Settings>, setKey: (key: string) => void): HTMLElement {
  const names = el('datalist', { id: 'chat-models' });
  const status = el('p', { class: 'srcline', role: 'status' });
  const where = el('p', { class: 'srcline' });
  const url = el('input', { id: 'set-chat-url', class: 'inp', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: current.chatUrl, placeholder: 'http://192.168.1.20:8000', 'aria-describedby': 'set-chat-where' });
  const model = el('input', { id: 'set-chat-model', class: 'inp', type: 'text', autocomplete: 'off', spellcheck: 'false', value: current.chatModel, list: 'chat-models' });
  const key = el('input', { id: 'set-chat-key', class: 'inp', type: 'password', autocomplete: 'off', value: getChatKey() });
  where.id = 'set-chat-where';
  const showWhere = () => {
    const base = baseUrl(url.value);
    where.textContent = !url.value.trim() ? 'Adresse donnée par la personne qui a installé le serveur. Il doit parler le format OpenAI (vLLM, SGLang, llama.cpp, LM Studio, Ollama…).'
      : !base ? 'Adresse non valide. Exemple : http://192.168.1.20:8000'
        : isPrivateAddress(base) ? `Polis appellera ${base}. Vos questions et les données de la parcelle y sont envoyées.`
          : `Attention, ${base} n’est pas une adresse locale : vos questions et les données de la parcelle partiront sur internet.`;
  };
  url.addEventListener('input', () => { draft.chatUrl = url.value.trim(); showWhere(); });
  let known: Model[] = [];
  const setModel = () => {
    draft.chatModel = model.value.trim();
    draft.chatModelName = known.find((m) => m.id === draft.chatModel)?.name ?? '';
  };
  model.addEventListener('input', setModel);
  key.addEventListener('input', () => setKey(key.value.trim()));
  showWhere();

  const test = el('button', { class: 'btn', type: 'button', onclick: async () => {
    test.disabled = true;
    status.textContent = 'Connexion au serveur…';
    try {
      const list = await listChatModels({ url: url.value, key: key.value.trim() }, AbortSignal.timeout(15_000));
      names.replaceChildren(...list.map((m) => el('option', { value: m.id, label: m.name })));
      known = list;
      if (list.length === 1 && !model.value.trim()) model.value = list[0].id;
      if (model.value.trim()) setModel();
      const missing = model.value.trim() && !list.some((m) => m.id === model.value.trim());
      status.textContent = !list.length ? 'Serveur joint, mais il n’a aucun modèle.'
        : `Serveur joint. Modèles : ${list.map((m) => (m.name === m.id ? m.id : `${m.id} (${m.name})`)).join(', ')}.${missing ? ` « ${model.value.trim()} » n’est pas dans cette liste.` : ''} La gestion des outils se vérifie à la première question.`;
    } catch (e) {
      status.textContent = /Abort|Timeout/.test((e as Error).name) ? 'Pas de réponse en 15 secondes. Vérifiez l’adresse et que le serveur est démarré.' : (e as Error).message;
    }
    test.disabled = false;
  } }, 'Tester et lister les modèles');

  return el('section', { id: 'set-chat' },
    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Assistant (votre serveur LLM)'),
    el('div', { class: 'field' }, el('label', { for: 'set-chat-url' }, 'Adresse du serveur'), url, where),
    el('div', { class: 'field' }, el('label', { for: 'set-chat-key' }, 'Clé API (facultative)'), key,
      el('p', { class: 'srcline' }, 'Gardée en clair dans ce navigateur, envoyée à ce serveur seulement, jamais exportée.')),
    el('div', { class: 'field' }, el('label', { for: 'set-chat-model' }, 'Modèle'), model, names,
      el('p', { class: 'srcline' }, 'Nom exact donné par le serveur. Il doit gérer les outils (tool calling).')),
    test, status);
}

/** The key goes straight to the local server, which has Windows encrypt it; it is never shown again. */
export function cesiumSection(onSaved?: () => void): { box: HTMLElement; save: () => Promise<boolean> } {
  const status = el('p', { id: 'set-cesium-status', class: 'srcline', role: 'status' }, 'Vérification…');
  const input = el('input', { id: 'set-cesium', class: 'inp', type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'set-cesium-status' });
  const erase = el('button', { class: 'btn', type: 'button', onclick: () => void run(clearKey) }, 'Effacer la clé');
  const show = (set: boolean, encrypted: boolean) => {
    erase.hidden = !set;
    status.textContent = !set ? 'Aucune clé enregistrée. Collez-la ici, puis enregistrez.'
      : encrypted ? 'Clé enregistrée, chiffrée par Windows pour votre compte. Collez-en une autre pour la remplacer.'
        : 'Clé gardée en mémoire pour cette session seulement, jamais écrite sur le disque. Il faudra la redonner la prochaine fois.';
  };
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    try {
      await action();
      input.value = '';
      const now = await readKey();
      show(!!now.key, now.encrypted);
      return true;
    } catch (e) {
      status.textContent = `Clé non enregistrée : ${(e as Error).message}`;
      return false;
    }
  };
  let saving: Promise<boolean> | null = null;
  /** A double click saves, and opens the view, only once. */
  const save = () => (saving ??= (async () => {
    const key = input.value.trim();
    if (!key) return true;
    const ok = await run(() => saveKey(key));
    if (ok) onSaved?.();
    else input.focus();
    return ok;
  })().finally(() => { saving = null; }));
  const used = el('p', { class: 'srcline' }, `${usageText()}. Le total exact est dans votre compte Cesium.`);
  const max = el('input', { id: 'set-cesium-limit', class: 'inp mono', type: 'number', min: 0, step: 10, value: limit(), onchange: () => {
    // Emptied by mistake, it must not become 0 and close the view.
    if (max.value.trim()) setLimit(Number(max.value));
    max.value = String(limit());
    used.textContent = `${usageText()}. Le total exact est dans votre compte Cesium.`;
  } });
  erase.hidden = true;
  void run(moveOldKey);
  return {
    save,
    box: el('div', { class: 'field' },
      el('label', { for: 'set-cesium' }, 'Clé Cesium ion'), input, status,
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => void save() }, 'Enregistrer la clé'), erase),
      el('p', { class: 'srcline' }, 'Envoyée uniquement à Cesium quand vous ouvrez la vue réaliste. Une clé limitée au droit « assets:read » suffit.'),
      el('label', { for: 'set-cesium-limit' }, 'Ouvertures de Google par mois, au plus'), max, used),
  };
}

/** Knowledge-base stats + export/import (backup, portability, studio sharing). */
function kbSection(): HTMLElement {
  const stat = el('div', { class: 'srcline' }, 'Base de connaissance : chargement…');
  void kb.stats().then((s) => {
    stat.textContent = `Base de connaissance : ${s.documents} document(s), ${s.confirmedZones}/${s.zones} zone(s) confirmée(s) — chaque PLU traité une seule fois.`;
  });

  const importInput = el('input', { type: 'file', accept: 'application/json', style: 'display:none' }) as HTMLInputElement;
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as KbExport;
      await kb.importAll(data);
      alert('Base importée. Rechargement…');
      location.reload();
    } catch (e) {
      alert('Import impossible : ' + (e as Error).message);
    }
  });

  return el('div', { style: 'margin-top:14px' },
    el('p', { class: 'eyebrow' }, 'Base de connaissance PLU'),
    stat,
    el('div', { class: 'actions' },
      el('button', {
        class: 'btn',
        onclick: async () => downloadJson(await kb.exportAll(), `polis-kb-${new Date().toISOString().slice(0, 10)}.json`),
      }, 'Exporter (JSON)'),
      el('button', { class: 'btn', onclick: () => importInput.click() }, 'Importer'),
      importInput));
}

export function openSettings(at?: 'chat'): void {
  const current = getSettings();
  const draft: Partial<Settings> = {};
  let chatKey: string | null = null;
  const back = document.activeElement as HTMLElement | null;

  const close = () => {
    backdrop.remove();
    back?.focus();
  };
  const cesium = cesiumSection();
  const save = async () => {
    if (!(await cesium.save())) return; // the reason is shown beside the field
    saveSettings(draft);
    if (chatKey !== null) saveChatKey(chatKey);
    // The assistant's settings apply at once: a reload would lose the open parcel.
    if (Object.keys(draft).some((k) => !k.startsWith('chat'))) return location.reload();
    close();
    window.dispatchEvent(new Event('polis:settings'));
  };
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } });

  const modal = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'set-title', onkeydown: (e) => { if ((e as KeyboardEvent).key === 'Escape') close(); } },
    el('h2', { id: 'set-title' }, 'Réglages'),
    el('p', { class: 'hint' }, 'Points d’accès et modèle local. Enregistré sur cette machine.'),

    el('p', { class: 'eyebrow' }, 'Vue réaliste 3D (Google, par Cesium)'),
    cesium.box,

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Modèle LLM (Ollama)'),
    modelField(current, draft),
    field('URL Ollama', current.ollamaUrl, 'Par défaut proxy /api/ollama (→ http://127.0.0.1:11434).', 'ollamaUrl', draft),
    numField('Contexte (num_ctx)', current.ollamaNumCtx,
      'Tokens de contexte. 4096 = CPU/faible RAM (petites fenêtres). Sur GPU (ex. RTX 6000, 24 Go) : ' +
      '32768 pour traiter un chapitre entier d’un coup — et choisissez un modèle plus grand (gemma3:12b ou gemma3:27b).',
      'ollamaNumCtx', draft),

    chatSection(current, draft, (k) => { chatKey = k; }),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Fonds de carte'),
    field('Plan (WMTS/XYZ)', current.basemapPlan, 'Gabarit avec {z}/{x}/{y}. Défaut : IGN Plan.', 'basemapPlan', draft),
    field('Ortho (WMTS/XYZ)', current.basemapOrtho, 'Défaut : IGN Orthophotos.', 'basemapOrtho', draft),
    field('OSM', current.basemapOsm, 'Défaut : tuiles OpenStreetMap.', 'basemapOsm', draft),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Documents PLU'),
    field('Base documents', current.pluDocBase, 'Préfixe appliqué aux liens de règlement relatifs / absents (optionnel).', 'pluDocBase', draft),

    kbSection(),

    el('div', { class: 'actions', style: 'margin-top:16px' },
      el('button', { class: 'btn primary', onclick: save }, 'Enregistrer'),
      el('button', { class: 'btn', onclick: close }, 'Annuler'),
      el('button', {
        class: 'btn',
        style: 'margin-left:auto',
        onclick: async () => { resetSettings(); await clearKey().catch(() => {}); location.reload(); },
        title: 'Restaurer les valeurs par défaut',
      }, 'Réinitialiser')),
  );
  void DEFAULT_SETTINGS;
  backdrop.append(modal);
  document.body.append(backdrop);
  if (at === 'chat') {
    modal.querySelector('#set-chat')?.scrollIntoView();
    modal.querySelector<HTMLElement>('#set-chat-url')?.focus();
  } else modal.querySelector<HTMLElement>('.inp')?.focus();
}
