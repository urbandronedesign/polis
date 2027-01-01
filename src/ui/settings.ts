/**
 * Settings modal — where the studio inputs endpoints (basemap tiles, PLU document
 * base) and the local LLM model, without touching code. Saving persists to
 * localStorage and reloads so the map re-initialises with the new tile sources.
 */

import { el } from './dom';
import { canTouch, largeTargets, setLargeTargets, setTableScreen, tableScreen } from './touch';
import { library } from '../library/client';
import { assistantSection } from './assistantSettings';
import { getSettings, saveSettings, resetSettings, DEFAULT_SETTINGS, type Settings } from '../config';
import { clearKey, moveOldKey, readKey, saveKey } from '../realistic/key';
import { limit, setLimit, usageText } from '../realistic/quota';
import { kb } from '../kb/store';
import { downloadJson } from '../report/export';
import { setTheme, theme, type Theme } from './theme';
import { listModels } from '../llm/ollama';
import { setTrial, trialOn } from '../volume/trials';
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
/** Where the projects are kept. It is changed in the projects window, which knows what is open. */
function projectsSection(close: () => void): HTMLElement {
  const where = el('p', { class: 'srcline', style: 'overflow-wrap:anywhere' });
  const box = el('div', { hidden: true }, el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Dossier des projets'), where,
    el('button', { class: 'btn', type: 'button', onclick: () => { close(); document.querySelector<HTMLElement>('.rail-projects')?.click(); } }, 'Changer de dossier, ou retrouver d’anciens projets…'));
  void library.place().then((p) => { where.textContent = p.dir ?? 'Le choix du dossier est illisible.'; box.hidden = false; }, () => { /* this Polis has no library */ });
  return box;
}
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
      alert('Base importée. Aucune règle n’arrive confirmée : Polis cherche d’abord chaque citation dans le règlement officiel, puis vous confirmez. Rechargement…');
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
      importInput),
    el('p', { class: 'srcline' }, 'Un import ajoute seulement ce qui manque ici, sans texte de règlement et sans règle confirmée.'));
}

function themeField(): HTMLElement {
  const names: Record<Theme, string> = { dark: 'Sombre', light: 'Clair' };
  const buttons = (Object.keys(names) as Theme[]).map((t) => {
    const b = el('button', { class: 'btn', type: 'button', onclick: () => { setTheme(t); show(); } }, names[t]);
    return { t, b };
  });
  const show = () => buttons.forEach(({ t, b }) => { b.classList.toggle('primary', t === theme()); b.setAttribute('aria-pressed', String(t === theme())); });
  show();
  return el('div', { class: 'field' },
    el('div', { role: 'group', 'aria-label': 'Apparence', style: 'display:flex;gap:8px' }, ...buttons.map((x) => x.b)),
    el('p', { class: 'srcline' }, 'S’applique tout de suite, sur cet ordinateur. Le plan, la maquette et les documents restent sur fond clair.'));
}

export function openSettings(at?: 'chat'): void {
  const current = getSettings();
  const draft: Partial<Settings> = {};
  const back = document.activeElement as HTMLElement | null;

  const close = () => {
    backdrop.remove();
    back?.focus();
  };
  const cesium = cesiumSection();
  const save = async () => {
    if (!(await cesium.save())) return; // the reason is shown beside the field
    saveSettings(draft);
    // Nothing changed, or only what applies at once: a reload would lose the open parcel.
    if (Object.keys(draft).length) return location.reload();
    close();
  };
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } });

  const modal = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'set-title', onkeydown: (e) => { if ((e as KeyboardEvent).key === 'Escape') { e.preventDefault(); close(); } } },
    el('h2', { id: 'set-title' }, 'Réglages'),
    el('p', { class: 'hint' }, 'Points d’accès et modèle local. Enregistré sur cette machine.'),

    el('p', { class: 'eyebrow' }, 'Apparence'),
    themeField(),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Table tactile'),
    el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-table', type: 'checkbox', checked: tableScreen(), onchange: (e) => setTableScreen((e.target as HTMLInputElement).checked) }),
      'Cet écran est une table tactile'),
    el('p', { class: 'srcline' }, 'S’applique tout de suite. Confirmer une règle demande alors toujours le geste lent, même si l’écran se présente à Windows comme une souris. Le clavier agit directement.'),
    canTouch() ? el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-large', type: 'checkbox', checked: largeTargets(), onchange: (e) => setLargeTargets((e.target as HTMLInputElement).checked) }),
      'Écran tactile : garder les grands boutons, même après la souris') : null,

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Essais'),
    el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-form', type: 'checkbox', checked: trialOn('form'), onchange: (e) => setTrial('form', (e.target as HTMLInputElement).checked) }),
      'Volume : modifier la forme par ses sommets, arêtes et faces'),
    el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-terrain', type: 'checkbox', checked: trialOn('terrain'), onchange: (e) => setTrial('terrain', (e.target as HTMLInputElement).checked) }),
      'Volume : terrain qui s’adapte au bâtiment'),
    el('p', { class: 'srcline' }, 'Allumés au départ, décochez pour les cacher. S’applique tout de suite. Les réglages du terrain et les formes sont enregistrés avec le projet.'),
    el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-plan', type: 'checkbox', checked: trialOn('plan'), 'aria-describedby': 'set-plan-note', onchange: (e) => setTrial('plan', (e.target as HTMLInputElement).checked) }),
      'Carte : plan IGN dessiné (vectoriel), à la place des images'),
    el('p', { id: 'set-plan-note', class: 'srcline' }, current.basemapPlan === DEFAULT_SETTINGS.basemapPlan
      ? 'Éteint au départ. S’applique tout de suite. Plus léger à charger, net de près. Si l’IGN ne répond pas, les images reviennent. Après « Demi-tour » à la table, les images servent aussi : leurs noms tournent avec la carte.'
      : 'Sans effet ici : un autre plan est réglé plus bas, dans « Fonds de carte ».'),

    el('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' },
      el('input', { id: 'set-recul', type: 'checkbox', checked: trialOn('recul'), 'aria-describedby': 'set-recul-note', onchange: (e) => setTrial('recul', (e.target as HTMLInputElement).checked) }),
      'Volume : recul dessiné au sol et sur le bâtiment'),
    el('p', { id: 'set-recul-note', class: 'srcline' }, 'Éteint au départ. S’applique tout de suite, dans « Volume ». Trait plein : les reculs que vous avez retenus (« Recul du PLU »). Tirets : la règle inventée (« Cas d’essai de recul »).'),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Vue réaliste 3D (Google, par Cesium)'),
    cesium.box,

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Modèle LLM (Ollama)'),
    modelField(current, draft),
    field('URL Ollama', current.ollamaUrl, 'Par défaut proxy /api/ollama (→ http://127.0.0.1:11434).', 'ollamaUrl', draft),
    numField('Contexte (num_ctx)', current.ollamaNumCtx,
      'Tokens de contexte. 4096 = CPU/faible RAM (petites fenêtres). Sur GPU (ex. RTX 6000, 24 Go) : ' +
      '32768 pour traiter un chapitre entier d’un coup — et choisissez un modèle plus grand (gemma3:12b ou gemma3:27b).',
      'ollamaNumCtx', draft),

    assistantSection(at === 'chat'),

    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Fonds de carte'),
    field('Plan (WMTS/XYZ)', current.basemapPlan, 'Gabarit avec {z}/{x}/{y}. Défaut : IGN Plan.', 'basemapPlan', draft),
    field('Ortho (WMTS/XYZ)', current.basemapOrtho, 'Défaut : IGN Orthophotos.', 'basemapOrtho', draft),
    field('OSM', current.basemapOsm, 'Défaut : tuiles OpenStreetMap.', 'basemapOsm', draft),


    projectsSection(close),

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
    const title = modal.querySelector<HTMLElement>('#set-title')!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  } else modal.querySelector<HTMLElement>('.inp')?.focus();
}
