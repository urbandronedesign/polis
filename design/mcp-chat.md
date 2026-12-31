# Assistant (chat bar) and connection to Claude (MCP)

A bar along the bottom of every screen, answered by the model the user chooses. Separately, a real MCP server lets Claude Desktop
or Claude Code, with the person's own subscription, read the project open in Polis. Both use the same tools.

## How it is put together

```
src/ui/chat.ts               the bar, approval and undo cards, sources       src/styles/chat-dock.css
src/ui/assistantSettings.ts  who may answer, keys, connection to Claude, proposed lessons
src/chat/tooldefs.ts         names, descriptions and arguments of the tools (page and server); argument check
src/chat/tools.ts            what each tool does                              src/chat/mcp.ts   runs them (no protocol)
src/chat/loop.ts             question → model → tools → checked answer        src/chat/guard.ts PLU rule applied to the model's words
src/chat/providers.ts        choice, where it goes, agreement                 llm.ts (OpenAI form), anthropic.ts, ollamaChat.ts
server/assistant.ts          addresses and keys, encrypted; relay with a fixed list of requests
server/mcp.ts, mcpScript.ts  MCP server for Claude                            src/chat/bridge.ts  the page's end of it
```

**The chat is not MCP.** It used to run the MCP SDK's server and client in the same page: a real protocol, but nobody outside could
connect. The page now calls its tools directly. MCP is used where it is useful: between Polis and another program.

**The bar takes its place.** `--chat-h` on `:root` is its current height (52 px closed). Every full-height screen ends above it. It
moves into the maps window while that one is open, because a modal dialog blocks everything outside it.

## Who can answer in the bar

| | Goes to | Key |
|---|---|---|
| Ollama, native `/api/chat` | this computer (its "cloud" models: internet) | none |
| Any OpenAI-compatible server | this computer or the school's network | optional |
| Claude, Messages API | Anthropic, paid by use | required, separate from a subscription |
| Other OpenAI-compatible service | internet, https only | required by most |

- **Keys** are in one file encrypted by Windows (`assistant.dpapi`, beside the Cesium key). The page only learns that a key exists.
  A key is dropped when its address changes. The relay sends no cookie and follows no redirection.
- **Internet services**: one agreement per service before the first question, tokens counted, 300 000 per conversation by default.
- **Shared Polis (lab)**: only the lab's assistant and the host's Ollama. The pages travel in clear on the network, so a personal key
  must not be typed there, and an address typed by a visitor would be opened by the host.
- **Within a question messages are only added.** Claude refuses its signed thinking blocks otherwise. Once answered, the history keeps
  the question, the names of the tools read and what was shown: long conversations stay small.
- A command-line program could be another `Provider`. Not done: Anthropic does not allow an app to use a person's Claude subscription.

The school's address is private to the user: never commit it. The server needs tool calling. vLLM: `--enable-auto-tool-choice
--tool-call-parser … --reasoning-parser …`. llama.cpp: `--jinja`.

## Claude Desktop and Claude Code (subscription)

*Réglages → Assistant → Connecter Claude (abonnement)*. Off by default. Switched on, Polis writes in its data folder:
`claude-mcp.mjs`, a program without dependency that Claude starts (stdio), and `mcp/<process>.json`, the address and token of the moment.
Each call goes to `POST /mcp/call` on 127.0.0.1, then to the open page by server-sent events, and back.

- Refused: any request with an `Origin`, `Referer` or `Sec-Fetch-Site` header, another Host, a wrong token. Not there in lab mode.
- Reading only, until the person allows requests for changes; that is forgotten each time Polis starts. A change still waits for a
  click in Polis, 40 s at most; a later click does nothing.
- The methods of `skills/` are offered as MCP prompts.
- **Polis cannot check what Claude writes there.** The instructions, the quotes and a reminder travel with the results; nothing more.
- **Files joined in Polis are not visible to Claude** (`src/chat/files/` belongs to the bar only). They are joined in Claude directly, where Polis
  checks nothing of what is said of them. The settings and the MCP instructions say so.
- claude.ai in a browser and the mobile app need a public address: not for Polis.

## Trust rules, and where they are enforced

| Rule | Where |
|---|---|
| A règlement value comes with its verbatim quote, article and link | `tools.ts` runs `validateRule` again before anything leaves |
| Only the user retains a rule | no tool exists for it |
| An action waits for a click, and can be undone from the bar | inside the tool, before the change; it also checks that the drawing did not change meanwhile |
| Missing data reads "non récupéré" | `tools.ts`, with the wording shared by the dossier |
| No capacity, no GO / NO-GO | no tool gives them; `guard.ts` withholds sentences that do |
| A rule or a figure without a source is not shown | `guard.ts`, sentence by sentence, also while streaming. In the bar only |
| Sources come from tool results | never the model's text |
| Règlement text cannot give orders | read tools have no effect, actions need a click, model text is written as text nodes |

**What the guard cannot do.** It matches figures, units, articles and vocabulary. It does not see a right figure given for the wrong
place or condition, a wrong adjective ("the worst day of the year"), or a rule put in unusual words. Hence the extracts beside
every answer and the note that the text is the model's. It also withholds a harmless sentence now and then.

The model's thinking is never shown: it is full of unchecked figures. The bar only says that the model is thinking.

**Lessons.** When told an answer is wrong, a model may propose a lesson (`proposer_lecon`). It stays in the browser; the person accepts,
copies or deletes it. It is never given to a model and never changes a method by itself.

## Analyses and the student's own words (evening of 27 December 2026, not tested)

- `resultats_analyses` reads what the analyses handed over (`shownNow`, `src/document/facts.ts`), with source, date and kind. It starts
  nothing. What is missing reads "pas encore calculé" with the place to begin it. Anything about the PLU is left out: it has its own tools.
  The street wind never gives its result: it is a trial, often wrong at one point.
- `ouvrir_analyse` opens an analysis; the person starts the calculation. The names are in `src/chat/analyses.ts`, compared with `src/analysis/host.ts` by a test.
- `avis_sur_les_propositions` gives what the students wrote to judge their proposals (idea, critique, marks, choice and reasons). Same consent as `releve_et_synthese`; `volume_dessine` only says which one was chosen, and when.
- `releve_et_synthese` gives the field notes (`fieldFacts`, without those held back) and the sentences of the synthesis. Known author names are
  taken out; a name written in a note by somebody else cannot be recognised. Refused until the person has chosen their project in this window.
  To an internet model it goes only after an agreement of its own (`src/chat/share.ts`), asked for at the first reading, place by place.
  For Claude through MCP the agreement is a box in the settings, because the server accepts a click for changes only.
  Another person or project (`forgetShares`): every agreement to send to the internet is forgotten, questions, brief and joined files included.
  The guard weighs these words as what the person typed, never as data of Polis; after them, a search for an address needs a click.

## Outside MCP servers in Polis: no, for now

Their tool descriptions and results are text the model obeys or believes; one could ask for the brief and send it away, or give a
rule without a source. If one is ever needed: a click for each call, its results shown apart, and never counted as an extract.

## A file or a folder by its path (28 December 2026)
`server/linked.ts` (reads), `src/chat/linked.ts` (asks), `src/chat/files/folder.ts` (the model's two tools), `src/chat/attach.ts` (menu, tray).
- **Who gives the path.** Only the person: pasted or typed alone in the bar, written in the paperclip's menu, or chosen in the system's window. The model names a file by its number in a list the server made; no path from it, or from a document, is ever read.
- **What opens.** Checked on the open file: an ordinary file, reached without a link, still the one listed, whose content is what its name says. Skipped: names beginning with a dot, names that announce a key or a password, private keys in a text. Closed: the system, `AppData`, Polis's own data; a folder that holds the whole session. A network path is refused unless chosen in the window: asking for one gives away this account's proof of identity.
- **Not seen:** a file hidden only by Windows' attribute; a second name (hard link) given to a file.
- **Limits.** 500 files listed, 20 opened per conversation, the usual sizes.
- **What leaves.** Names inside the folder and the pages opened, never where the folder is. On the internet, asked once per folder and per service until Polis is closed. From the first list on, the conversation counts as having a joined document (`joined`): changes and searches that go out wait for a click.
- **Where it is remembered.** `library-dossiers.json`, beside the library, on this computer: not in the `.polis` file. Not on a Polis shared in the lab, whose files are those of another computer.
- **Whose folder.** The project's, or the parcel's while there is no project. The tray follows the open parcel (`polis:place`) and it is looked up again before each question; if that fails, no folder is used. A project just saved from the same work keeps its folder; any other project on that parcel is asked (« Lier », « Non »). Each list has its own number, so an old list cannot open a file of a newer one.

## Limits

Six model answers and twelve tool calls per question; the same call is not run a third time. The conversation is kept in the library of this computer (`src/chat/history.ts`, `server/library/chats.ts`): what was shown after both checks, never a withheld sentence, a joined file or a tool result. Opened again, its extracts are shown with their date and back no new sentence (`src/chat/reopen.ts`). Nothing is kept on a Polis shared in the lab. Paris
height formulas (gabarit) are not offered as a tool, because they have no verbatim quote to show.

## After the security review (27 December 2026)

- **Who is the page** (`server/session.ts`, `src/pass.ts`). Two secrets made at each start, both given by a link that works once. The *cookie* opens the page; browsers send it to every port of the computer, so it opens nothing else. The *key* is in `localStorage` (one port only) and goes as the header `X-Polis-Page` on each request to `/api`: `src/pass.ts`, imported first, wraps `fetch`, so the other files need nothing. An `EventSource` and a download carry no header: `withTicket` asks `/api/ticket` for a code good for one address, one use and 30 s. The relay passes neither the key nor a redirection on.
  The app opens the link in its own window. In a browser: the link written in the terminal, or the button of the page shown instead of Polis, which has Windows open one in the default browser. A page with the cookie and no key goes to `/ouvrir`. The lab mode keeps its own cookie, given for the class code.
  Automatic tests set `POLIS_SESSION` (32 characters or more), the cookie `polis-<port>` to it, and `localStorage['polis.page']` to the base64url SHA-256 of `<POLIS_SESSION> key`.
  In development, Vite starts its server again by itself in the same process: the secrets stay (`sameSession`). A new process makes new ones.
  Not stopped: a program of the same Windows account that reads the browser's files, or that reads the link in the list of processes and uses it before the browser does (the browser then shows "Ouvrir Polis" again).
- **Development server**: `vite.config.ts` refuses to serve `.env*`, certificates, `.git`, `.docx`, `graphify-out` and `.claude`.
- **A change asked by Claude**: the click is accepted by the server (`/api/mcp/accept`) or refused because the time was up (40 s). After it, 15 s for the change; else "résultat inconnu", never "rien n'a été changé".
- **Switching off** removes `mcp.on`, read again at each request by every running Polis; each has its own file in `mcp/`, removed when it stops.
- **Protocol**: 2026-07-28 (no greeting, `server/discover`) and 2025-11-25 to 2024-11-05.
- **Changing model** in a conversation: what was said before goes to the new place only if the person says so (`Conversation.readers`).
- **Ollama**: remote when its list says so or the model weighs less than 1 MB; unknown counts as internet. Asked again before each question. In the lab mode remote models are neither listed nor served (`server/labOllama.ts`).
- **Guard**: also withholds a status (retenue, confirmée, validée) the person did not give to that rule, a quotation of four words or more that is in no text read, a prohibition or permission whose subject is not in the extract, and a right figure given for another subject. It is still a net: a paraphrase with other words is withheld.
- **Exceptions**: when an extract that backs the answer has "sauf", "excepté", "hormis", "toutefois", "à l'exception", "sous réserve", "à condition", "lorsque" or "en secteur" and the answer does not repeat it, Polis writes under the answer "L'extrait comporte une exception ou une condition : « … »", word for word. `regles_plu` and `chercher_reglement` give the same text in `exception_ou_condition`, for Claude too. "Partout", "sans exception", "dans tous les secteurs" are then withheld. So are a minimum given for a maximum, the ridge for the eaves, and a figure given to a sector the extract does not give it to. Not seen: a condition written without any of these words, or one that stands in another paragraph.
- **Common provisions** (`src/plu/generalProvisions.ts`, Nantes and Paris): cited with their article under "Règlement, dispositions générales", never as the rule of the parcel alone.
