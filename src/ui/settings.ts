/**
 * Settings modal — where the studio inputs endpoints (basemap tiles, PLU document
 * base) and the local LLM model, without touching code. Saving persists to
 * localStorage and reloads so the map re-initialises with the new tile sources.
 */

import { el } from './dom';
import { getSettings, saveSettings, resetSettings, DEFAULT_SETTINGS, type Settings } from '../config';

function field(label: string, value: string, hint: string, key: keyof Settings, store: Partial<Settings>): HTMLElement {
  const input = el('input', {
    class: 'inp',
    type: 'text',
    value,
    oninput: (e) => {
      store[key] = (e.target as HTMLInputElement).value;
    },
  });
  return el('div', { class: 'field' },
    el('label', {}, label),
    input,
    hint ? el('div', { class: 'srcline' }, hint) : null);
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
    field('Modèle', current.ollamaModel, 'Tag exact affiché par `ollama list` (Gemma 4B = gemma3:4b).', 'ollamaModel', draft),
    field('URL Ollama', current.ollamaUrl, 'Par défaut proxy /api/ollama (→ http://127.0.0.1:11434).', 'ollamaUrl', draft),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Fonds de carte'),
    field('Plan (WMTS/XYZ)', current.basemapPlan, 'Gabarit avec {z}/{x}/{y}. Défaut : IGN Plan.', 'basemapPlan', draft),
    field('Ortho (WMTS/XYZ)', current.basemapOrtho, 'Défaut : IGN Orthophotos.', 'basemapOrtho', draft),
    field('OSM', current.basemapOsm, 'Défaut : tuiles OpenStreetMap.', 'basemapOsm', draft),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Documents PLU'),
    field('Base documents', current.pluDocBase, 'Préfixe appliqué aux liens de règlement relatifs / absents (optionnel).', 'pluDocBase', draft),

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
