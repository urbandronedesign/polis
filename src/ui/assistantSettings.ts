/**
 * Settings of the assistant: who may answer in the bar, and how Claude Desktop or Claude Code is
 * linked to the open project. Everything here applies at once. A key goes from its field to the local
 * server, which has Windows encrypt it; it is never shown again.
 */

import { getSettings, saveSettings, type ChatProvider } from '../config';
import { baseUrl, isAssumedLocal, whereOf } from '../chat/address';
import { mayShare, OUTSIDE, share } from '../chat/share';
import { draftOf, lessons, removeLesson, setLesson } from '../chat/lessons';
import { PROBLEMS } from '../chat/tooldefs';
import { mcpState, setMcp, withTicket } from '../chat/bridge';
import { canUseTools, LlmError, type Model } from '../chat/llm';
import { choice, choose, CLAUDE_DEFAULT, known, learnTools, providerOf, refresh, saveSlot, toolsOf } from '../chat/providers';
import type { McpState } from '../../server/mcp';
import { el } from './dom';

const why = (e: unknown) => (/Abort|Timeout/.test((e as Error).name) ? 'Pas de réponse. Vérifiez l’adresse, et que le serveur est démarré.' : e instanceof LlmError ? e.message : 'Échec inattendu. Réessayez.');

/** The models of one server: pick one, and check that it can use tools. */
function models(p: ChatProvider): { box: HTMLElement; load: () => Promise<void> } {
  const status = el('p', { class: 'srcline', role: 'status' });
  const select = el('select', { id: `ai-model-${p}`, class: 'inp', onchange: () => show() });
  const use = el('button', { class: 'btn primary', type: 'button', onclick: () => { const m = picked(); if (m) { choose(p, m); show(); } } }, 'Utiliser ce modèle');
  const check = el('button', { class: 'btn', type: 'button', onclick: () => void test() }, 'Vérifier les outils');
  const row = el('div', { class: 'field', hidden: true }, el('label', { for: `ai-model-${p}` }, 'Modèle'), select, el('div', { class: 'actions' }, use, check));
  let list: Model[] = [];
  const picked = () => list[select.selectedIndex];
  const show = () => {
    const m = picked();
    if (!m) return;
    const can = toolsOf(p, m);
    const c = choice();
    const on = c?.provider === p && c.model === m.id;
    use.disabled = on;
    check.hidden = can === true;
    status.textContent = `${on ? 'Ce modèle répond dans la barre. ' : ''}${can === true ? 'Il sait utiliser les outils : il lit le projet.' : can === false ? 'Il n’utilise pas les outils : il ne voit pas le projet. Choisissez-en un autre.' : 'On ne sait pas encore s’il utilise les outils, nécessaires pour lire le projet.'}`;
  };
  const test = async () => {
    const m = picked();
    if (!m) return;
    check.disabled = true;
    status.textContent = 'Une courte question d’essai est envoyée… Un modèle local peut mettre une minute à démarrer.';
    try {
      learnTools(p, m.id, await canUseTools(providerOf(p).chat(m.id), AbortSignal.timeout(180_000)));
      show();
    } catch (e) {
      status.textContent = why(e);
    }
    check.disabled = false;
  };
  const load = async () => {
    status.textContent = 'Recherche des modèles…';
    row.hidden = true;
    try {
      list = await providerOf(p).models(AbortSignal.timeout(15_000));
      select.replaceChildren(...list.map((m) => el('option', {}, `${m.name}${m.remote ? ' (sur internet)' : p === 'ollama' && m.remote === undefined ? ' (peut-être sur internet)' : ''}${m.tools === false ? ' : sans outils' : ''}`)));
      if (!list.length) return void (status.textContent = p === 'ollama' ? 'Ollama marche, mais n’a aucun modèle. Dans un terminal : ollama pull, suivi du nom d’un modèle marqué « tools » sur ollama.com.' : 'Connexion réussie, mais ce serveur n’a aucun modèle.');
      const c = choice();
      select.selectedIndex = Math.max(0, list.findIndex((m) => (c?.provider === p ? m.id === c.model : p === 'anthropic' ? m.id === CLAUDE_DEFAULT : m.tools)));
      row.hidden = false;
      show();
    } catch (e) {
      status.textContent = p === 'ollama' ? 'Ollama ne répond pas sur cet ordinateur : il n’est pas installé, ou pas démarré.' : why(e);
    }
  };
  return { box: el('div', {}, row, status), load };
}

function slot(p: ChatProvider, title: string, state: string, open: boolean, onOpen: () => void, ...content: (Node | null)[]): HTMLElement {
  let first = true;
  const box = el('details', { class: 'ai-slot', id: `ai-${p}`, open, ontoggle: () => { if (box.open && first) { first = false; onOpen(); } } },
    el('summary', {}, title, el('span', {}, state)), el('div', {}, ...content));
  return box;
}

function serverSlot(p: 'server' | 'anthropic' | 'cloud', title: string, intro: string[], open: boolean): HTMLElement {
  const s = known()?.slots[p];
  const list = models(p);
  const url = p === 'anthropic' ? null : el('input', { id: `ai-url-${p}`, class: 'inp', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: s?.url ?? '', placeholder: p === 'server' ? 'http://192.168.1.20:8000' : 'https://…/v1', 'aria-describedby': `ai-where-${p}` });
  const key = el('input', { id: `ai-key-${p}`, class: 'inp', type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': `ai-kept-${p}` });
  const where = el('p', { id: `ai-where-${p}`, class: 'srcline' });
  const kept = el('p', { id: `ai-kept-${p}`, class: 'srcline' });
  const status = el('p', { class: 'srcline', role: 'alert' });
  const erase = el('button', { class: 'btn', type: 'button', onclick: () => void act(null) }, 'Effacer');
  const save = el('button', { class: 'btn', type: 'button', onclick: () => void act({ ...(url ? { url: url.value } : {}), ...(key.value.trim() ? { key: key.value.trim() } : {}) }) }, 'Enregistrer et tester');
  const show = () => {
    const now = known()?.slots[p];
    const e = known()?.encrypted;
    erase.hidden = !now?.set;
    box.querySelector('summary span')!.textContent = now?.set ? 'réglé' : 'non réglé';
    kept.textContent = now?.hasKey ? `Clé enregistrée${e ? ', chiffrée par Windows pour votre compte' : ', en mémoire seulement : à redonner la prochaine fois'}. Elle n’est plus jamais affichée.`
      : `${p === 'server' ? 'Facultative. ' : ''}${e ? 'Elle sera chiffrée par Windows pour votre compte, jamais écrite dans le navigateur ni dans un projet.' : 'Elle restera en mémoire jusqu’à la fermeture de Polis.'}`;
  };
  const showWhere = () => {
    const base = url && baseUrl(url.value);
    where.textContent = !url?.value.trim() ? (p === 'server' ? 'Donnée par la personne qui a installé le serveur : vLLM, llama.cpp, LM Studio, LiteLLM… Tout serveur au format OpenAI convient.' : 'L’adresse « compatible OpenAI » indiquée par le service.')
      : !base ? 'Adresse non valide. Exemple : http://192.168.1.20:8000'
        : whereOf(base) === 'here' ? 'À un programme de cet ordinateur. Selon ses réglages, il peut répondre lui-même (LM Studio, llama.cpp) ou tout transmettre à un service internet (LiteLLM) : Polis ne peut pas le savoir.'
          : isAssumedLocal(base) ? `Adresse supposée locale : c’est le réseau qui décide où mène le nom « ${new URL(base).hostname} ». Les questions et les données de la parcelle iront à cette adresse. En cas de doute, demandez son numéro (192.168…).`
            : whereOf(base) === 'school' ? 'Sur votre réseau : les questions et les données de la parcelle vont à ce serveur. S’il les transmet ailleurs, Polis ne peut pas le savoir.'
            : 'Sur internet : les questions et les données de la parcelle partiront chez ce service.';
  };
  const act = async (entry: { url?: string; key?: string } | null) => {
    save.disabled = true;
    status.textContent = '';
    try {
      await saveSlot(p, entry);
      key.value = '';
      if (!entry && url) url.value = '';
      show();
      showWhere();
      window.dispatchEvent(new Event('polis:settings'));
      if (entry) await list.load();
      else list.box.hidden = true;
      if (entry) list.box.hidden = false;
    } catch (e) {
      status.textContent = why(e);
    }
    save.disabled = false;
  };
  url?.addEventListener('input', showWhere);
  const box = slot(p, title, '', open, () => { if (known()?.slots[p].set) void list.load(); },
    ...intro.map((t) => el('p', {}, t)),
    url && el('div', { class: 'field' }, el('label', { for: url.id }, 'Adresse'), url, where),
    el('div', { class: 'field' }, el('label', { for: key.id }, p === 'server' ? 'Clé (si le serveur en demande une)' : 'Clé API'), key, kept),
    el('div', { class: 'actions' }, save, erase), status, list.box);
  show();
  showWhere();
  return box;
}

function copyable(text: string): HTMLElement {
  const b = el('button', { class: 'btn', type: 'button', onclick: () => {
    void navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copié'; }, () => { b.textContent = 'À copier à la main'; });
    window.setTimeout(() => { b.textContent = 'Copier'; }, 2000);
  } }, 'Copier');
  return el('div', { class: 'ai-code' }, el('code', {}, text), b);
}

/** Claude Desktop and Claude Code come to Polis, with the person's own subscription (server/mcp.ts). */
function subscription(open: boolean): HTMLElement {
  const live = el('p', { role: 'status' });
  const how = el('div', { hidden: true });
  const on = el('input', { type: 'checkbox', onchange: () => void change({ on: on.checked }) });
  const edit = el('input', { type: 'checkbox', onchange: () => void change({ edit: edit.checked }) });
  const show = (s: McpState | null) => {
    if (!s) return;
    on.checked = s.on;
    edit.checked = s.edit;
    box.querySelector('summary span')!.textContent = s.clients.length ? 'connecté' : s.on ? 'en attente' : 'coupé';
    live.textContent = s.clients.length ? `Connecté : ${s.clients.join(', ')}.` : s.on ? 'Non connecté : aucun programme Claude ne s’est encore présenté. Suivez une des deux voies ci-dessous.' : '';
    how.hidden = !s.on;
    if (how.childElementCount || !s.on) return;
    how.append(
      el('label', { class: 'ai-check' }, edit, el('span', {}, 'Autoriser les demandes de changement : ouvrir une parcelle, modifier le bâtiment, changer d’étape à l’écran. Une parcelle ou un bâtiment ne changent qu’après votre clic, ici. Coupé à chaque démarrage de Polis.')),
      el('h3', {}, 'Avec Claude Desktop'),
      el('ol', {},
        el('li', {}, el('button', { type: 'button', class: 'btn', onclick: () => void withTicket('/api/mcp/polis.mcpb').then((href) => el('a', { href, download: 'polis.mcpb' }).click(), (e: Error) => { live.textContent = e.message; }) }, 'Télécharger l’extension Polis')),
        el('li', {}, 'Dans Claude Desktop : Settings, Extensions, Advanced settings, Install Extension, puis choisissez polis.mcpb.'),
        el('li', {}, 'Dans une conversation, demandez par exemple : « Avec Polis, présente la parcelle ouverte. »')),
      el('p', {}, 'Si l’extension ne s’installe pas : Settings, Developer, Edit Config, ajoutez ce texte, puis quittez et rouvrez Claude Desktop. Cette voie demande Node.js sur cet ordinateur.'),
      copyable(JSON.stringify({ mcpServers: { polis: { command: 'node', args: [s.script] } } }, null, 2)),
      el('h3', {}, 'Avec Claude Code'),
      el('p', {}, 'Dans un terminal, une seule fois (demande Node.js). Puis « /mcp » dans Claude Code montre l’état.'),
      copyable(`claude mcp add --transport stdio --scope user polis -- node "${s.script}"`));
  };
  const change = async (c: { on?: boolean; edit?: boolean }) => {
    try {
      show(await setMcp(c));
    } catch (e) {
      live.textContent = why(e);
    }
  };
  const box = el('details', { class: 'ai-slot', id: 'ai-claude', open }, el('summary', {}, 'Connecter Claude (abonnement)', el('span', {})), el('div', {},
    el('p', {}, 'Votre abonnement Claude ne peut pas répondre dans la barre de Polis : Anthropic réserve cette connexion à ses propres applications. L’inverse marche : dans Claude Desktop ou Claude Code, avec votre compte, Claude lit le projet ouvert ici. Sans clé, et sans autre coût que l’abonnement et ses limites.'),
    el('p', {}, 'Ce que Claude lit part chez Anthropic : parcelle, données du site, brief, dessin, extraits du règlement. Polis ne voit jamais votre compte. Le site claude.ai et l’application mobile ne peuvent pas se connecter : Polis n’est joignable que depuis cet ordinateur.'),
    el('p', {}, 'Polis ne peut pas relire les réponses écrites dans Claude, comme il le fait dans sa barre : vérifiez chaque règle avec sa citation. Si Claude cherche une adresse, le texte cherché part aussi à l’IGN.'),
    el('p', {}, 'Les fichiers joints dans Polis ne sont pas visibles dans Claude. Joignez-les directement dans Claude : Polis ne vérifie pas ce que Claude en dit.'),
    el('label', { class: 'ai-check' }, on, el('span', {}, 'Laisser Claude lire le projet ouvert dans Polis')),
    el('label', { class: 'ai-check' }, el('input', { type: 'checkbox', checked: mayShare(OUTSIDE), onchange: (e: Event) => share(OUTSIDE, (e.target as HTMLInputElement).checked) }), el('span', {}, 'Laisser aussi Claude lire mes notes de terrain et ma synthèse : elles partent chez Anthropic, sans le nom des auteurs')),
    live, how));
  void mcpState().then(show, () => { live.textContent = 'État inconnu : Polis ne répond pas.'; });
  const heard = (e: Event) => {
    if (!box.isConnected) return window.removeEventListener('polis:mcp-state', heard);
    show((e as CustomEvent<McpState | null>).detail);
  };
  window.addEventListener('polis:mcp-state', heard);
  return box;
}

/** What the assistants suggested to improve in the methods. Read as text only; nothing here changes a method. */
function lessonsBox(): HTMLElement {
  const count = el('span', {});
  const box = el('div', {});
  const show = () => {
    const all = lessons();
    const open = all.filter((l) => l.status === 'proposée').length;
    count.textContent = all.length ? `${open} à lire, ${all.length} en tout` : 'aucune';
    box.replaceChildren(
      el('p', {}, 'Quand vous dites qu’une réponse est fausse, l’assistant peut proposer une leçon. Accepter ne change pas la méthode : vous copiez un brouillon, à relire et à ranger vous-même. Rien n’est envoyé.'),
      ...all.map((l) => {
        const copy = el('button', { class: 'btn', type: 'button', onclick: () => void navigator.clipboard.writeText(draftOf(l)).then(() => { copy.textContent = 'Copié'; }) }, 'Copier le brouillon');
        const act = (text: string, f: () => void) => el('button', { class: 'btn', type: 'button', onclick: () => { f(); show(); } }, text);
        return el('div', { class: 'ai-lesson' },
          el('p', {}, el('strong', {}, l.competence), ` · ${PROBLEMS[l.probleme] ?? l.probleme} · ${l.date} · ${l.status}`),
          el('p', {}, `Constat : ${l.constat}`), el('p', {}, `Attendu : ${l.attendu}`),
          el('div', { class: 'actions' },
            l.status === 'proposée' && act('Accepter', () => setLesson(l.id, 'acceptée')), l.status === 'proposée' && act('Refuser', () => setLesson(l.id, 'refusée')),
            l.status === 'acceptée' && copy, act('Supprimer', () => removeLesson(l.id))));
      }));
  };
  show();
  return el('details', { class: 'ai-slot', id: 'ai-lessons' }, el('summary', {}, 'Leçons proposées', count), box);
}

export function assistantSection(open: boolean): HTMLElement {
  const slots = el('div', {}, el('p', { class: 'srcline' }, 'Chargement…'));
  const limit = el('input', { id: 'ai-limit', class: 'inp mono', type: 'number', min: 20_000, step: 10_000, value: getSettings().chatLimit, onchange: () => {
    const v = Number(limit.value);
    if (Number.isFinite(v) && v >= 20_000) saveSettings({ chatLimit: Math.round(v) });
    limit.value = String(getSettings().chatLimit);
    window.dispatchEvent(new Event('polis:settings'));
  } });
  void refresh().then((s) => {
    if (s.lab) {
      return slots.replaceChildren(el('p', {}, 'Ce Polis est partagé par un autre ordinateur : l’assistant est celui du labo. Pour utiliser votre propre clé ou votre abonnement Claude, installez Polis sur votre ordinateur. Ici, une clé circulerait en clair sur le réseau.'));
    }
    const now = choice()?.provider;
    const local = models('ollama');
    slots.replaceChildren(
      slot('ollama', 'Ollama, sur cet ordinateur', 'gratuit, privé', open && now === 'ollama', () => void local.load(),
        el('p', {}, 'Les modèles installés répondent sur cet ordinateur. Ceux qu’Ollama fait tourner sur internet sont signalés, et demandent votre accord. Une recherche d’adresse par l’assistant envoie le texte cherché à l’IGN, et l’affiche. Installez Ollama (ollama.com), puis un modèle qui gère les outils.'), local.box),
      serverSlot('server', 'Serveur de l’école ou de ce PC', ['Un serveur de modèles sur votre réseau ou sur cet ordinateur.'], open && (now === 'server' || !now)),
      serverSlot('anthropic', 'Claude, par clé API', ['Payant à l’usage, sur un compte Anthropic Console distinct de l’abonnement Claude. La clé se crée sur platform.claude.com. Ce que l’assistant lit part chez Anthropic, aux États-Unis ou ailleurs selon ses conditions.'], open && now === 'anthropic'),
      serverSlot('cloud', 'Autre service internet', ['Tout service au format OpenAI, par son adresse et votre clé. Payant selon le service, qui reçoit ce que l’assistant lit.'], open && now === 'cloud'),
      subscription(false),
      lessonsBox(),
      el('div', { class: 'field' }, el('label', { for: 'ai-limit' }, 'Jetons payants par conversation, au plus'), limit,
        el('p', { class: 'srcline' }, 'Une question en utilise souvent 5 000 à 40 000, car les règles et les outils sont relus à chaque étape. Fixez aussi un plafond de dépense sur le site du service.')));
  }).catch((e) => slots.replaceChildren(el('p', { role: 'alert' }, why(e))));
  return el('section', { id: 'set-chat' },
    el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Assistant (barre du bas)'),
    el('p', { class: 'hint' }, 'Réglez qui peut répondre ; le choix se fait ensuite dans la barre. Ces réglages s’appliquent tout de suite.'),
    slots);
}
