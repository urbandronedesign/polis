/**
 * Settings modal — where the studio inputs endpoints (basemap tiles, PLU document
 * base) and the local LLM model, without touching code. Saving persists to
 * localStorage and reloads so the map re-initialises with the new tile sources.
 */

import { el } from './dom';
import { getSettings, saveSettings, resetSettings, DEFAULT_SETTINGS, type Settings } from '../config';
import { kb } from '../kb/store';
import { downloadJson } from '../report/export';
import { listModels } from '../llm/ollama';
import type { KbExport } from '../kb/types';

function field(label: string, value: string, hint: string, key: keyof Settings, store: Partial<Settings>): HTMLElement {
  const input = el('input', {
    class: 'inp',
    type: 'text',
    value,
    oninput: (e) => {
      store[key] = (e.target as HTMLInputElement).value as never;
    },
  });
  return el('div', { class: 'field' },
    el('label', {}, label),
    input,
    hint ? el('div', { class: 'srcline' }, hint) : null);
}

function numField(label: string, value: number, hint: string, key: keyof Settings, store: Partial<Settings>): HTMLElement {
  const input = el('input', {
    class: 'inp',
    type: 'number',
    value: String(value),
    oninput: (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(v)) store[key] = v as never;
    },
  });
  return el('div', { class: 'field' },
    el('label', {}, label),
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

export function openSettings(): void {
  const current = getSettings();
  const draft: Partial<Settings> = {};

  const close = () => backdrop.remove();
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } });

  const modal = el('div', { class: 'modal' },
    el('h2', {}, 'Réglages'),
    el('p', { class: 'hint' }, 'Points d’accès et modèle local. Enregistré sur cette machine.'),

    el('p', { class: 'eyebrow' }, 'Modèle LLM (Ollama)'),
    modelField(current, draft),
    field('URL Ollama', current.ollamaUrl, 'Par défaut proxy /api/ollama (→ http://127.0.0.1:11434).', 'ollamaUrl', draft),
    numField('Contexte (num_ctx)', current.ollamaNumCtx,
      'Tokens de contexte. 4096 = CPU/faible RAM (petites fenêtres). Sur GPU (ex. RTX 6000, 24 Go) : ' +
      '32768 pour traiter un chapitre entier d’un coup — et choisissez un modèle plus grand (gemma3:12b ou gemma3:27b).',
      'ollamaNumCtx', draft),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Fonds de carte'),
    field('Plan (WMTS/XYZ)', current.basemapPlan, 'Gabarit avec {z}/{x}/{y}. Défaut : IGN Plan.', 'basemapPlan', draft),
    field('Ortho (WMTS/XYZ)', current.basemapOrtho, 'Défaut : IGN Orthophotos.', 'basemapOrtho', draft),
    field('OSM', current.basemapOsm, 'Défaut : tuiles OpenStreetMap.', 'basemapOsm', draft),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Documents PLU'),
    field('Base documents', current.pluDocBase, 'Préfixe appliqué aux liens de règlement relatifs / absents (optionnel).', 'pluDocBase', draft),

    kbSection(),

    el('div', { class: 'actions', style: 'margin-top:16px' },
      el('button', { class: 'btn primary', onclick: () => { saveSettings(draft); location.reload(); } }, 'Enregistrer & recharger'),
      el('button', { class: 'btn', onclick: close }, 'Annuler'),
      el('button', {
        class: 'btn',
        style: 'margin-left:auto',
        onclick: () => { resetSettings(); location.reload(); },
        title: 'Restaurer les valeurs par défaut',
      }, 'Réinitialiser')),
  );
  void DEFAULT_SETTINGS;
  backdrop.append(modal);
  document.body.append(backdrop);
}
