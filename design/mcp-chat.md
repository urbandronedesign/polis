# Assistant (MCP chat)

A chat panel answered by the user's **own** LLM server (an OpenAI-compatible one, e.g. running Qwen4). The model reaches Polis
through MCP tools only. It opens from the bottom of the left rail and sits beside the map or the volume workshop.

## How it is put together

```
src/ui/chat.ts      panel, approval card, sources        src/chat/loop.ts   question → model → tools → checked answer
src/chat/tools.ts   the one tool registry                src/chat/guard.ts  PLU trust rule applied to the model's words
src/chat/mcp.ts     MCP server + client in the page      src/chat/llm.ts    /v1/chat/completions, streaming, tools
```

**MCP runs inside the page.** Parcel, rules and drawing live in the browser, so the official SDK's `McpServer` and `Client` are
joined by its in-memory transport. An HTTP endpoint in the Vite middleware would need a second channel to bring that state to the
server and the user's click back. The SDK is loaded when the panel is first opened.

**External MCP servers later.** The loop only knows `ToolHost` (`tools`, `call`). A second host would wrap an SDK `Client` on the
Streamable HTTP transport. Before adding one: ask for a click for each of its tools (its own `readOnlyHint` is not to be trusted),
and never count its results as règlement extracts.

**No proxy.** The page calls the configured address directly, without cookies or referrer. The server must allow web pages (CORS).
A relay in the dev middleware was built and removed: it was not needed, and it is one more thing that forwards requests.

## Trust rules, and where they are enforced

| Rule | Where |
|---|---|
| A règlement value comes with its verbatim quote, article and link | `tools.ts` runs `validateRule` again before anything leaves |
| Only the user retains a rule | no tool exists for it |
| An action waits for a click | inside the tool, before the change; it also checks that the drawing did not change meanwhile |
| Missing data reads "non récupéré" | `tools.ts`, with the wording shared by the dossier |
| No capacity, no GO / NO-GO | no tool gives them; `guard.ts` withholds sentences that do |
| A rule or a figure without a source is not shown | `guard.ts`, sentence by sentence, also while streaming |
| Sources come from tool results | `structuredContent.sources`, never the model's text |
| Règlement text cannot give orders | read tools have no effect, actions need a click, model text is written as text nodes |

**What the guard cannot do.** It matches figures, units, articles and vocabulary. It does not see a right figure given for the wrong
place or condition, a wrong adjective ("the worst day of the year"), or a rule put in unusual words. Hence the extracts beside
every answer and the note that the text is the model's. It also withholds a harmless sentence now and then.

The model's thinking is never shown: it is full of unchecked figures. The panel only says that the model is thinking.

## Settings

*Réglages → Assistant*: address, optional key, model. "Tester" lists the server's models. The key is stored apart from the other
settings, in clear text, in this browser only. Tools have no access to settings or keys. The address is private to the user: never commit it.

The server needs tool calling. vLLM: `--enable-auto-tool-choice --tool-call-parser qwen4 --reasoning-parser qwen4`. llama.cpp: `--jinja`.

## Limits

Six model answers and twelve tool calls per question. The conversation is not saved, and grows until the server's context is full;
"Nouvelle conversation" empties it. Paris height formulas (gabarit) are not offered as a tool, because they have no verbatim quote to show.
