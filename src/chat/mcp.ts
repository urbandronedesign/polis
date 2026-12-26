/**
 * MCP, inside the page: a real McpServer (the Polis tools) and a real Client (the chat),
 * joined by the SDK's in-memory transport. The chat only knows the client, so an external
 * MCP server can later be another `ToolHost` built on an HTTP transport (design/mcp-chat.md).
 */

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { ToolError, type ChatSource, type PolisTool } from './tools';
import type { LlmTool } from './llm';

export interface CallResult { text: string; failed: boolean; sources: ChatSource[] }

/** What the conversation loop needs from any set of tools. */
export interface ToolHost {
  tools: { title: string; action: boolean; spec: LlmTool }[];
  call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<CallResult>;
}

/** Enough for a small context window; the tools already cap their lists below this. */
const MAX_RESULT = 14_000;

export function createServer(tools: PolisTool[]): McpServer {
  const server = new McpServer({ name: 'polis', version: '0.1.0' });
  for (const t of tools) {
    server.registerTool(t.name, {
      title: t.title,
      description: t.description,
      inputSchema: fromJsonSchema<Record<string, unknown>>(t.input),
      annotations: { readOnlyHint: !t.action, destructiveHint: false, openWorldHint: t.name === 'chercher_adresse' },
    }, async (args, ctx) => {
      try {
        const { data, sources = [] } = await t.run(args, ctx.mcpReq.signal);
        return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: { sources } };
      } catch (e) {
        // Our own refusals are written for the model; anything else stays vague and shows in the console.
        if (!(e instanceof ToolError)) console.error(`Outil ${t.name}`, e);
        return { content: [{ type: 'text', text: e instanceof ToolError ? e.message : 'L’outil a échoué : donnée non récupérée.' }], isError: true };
      }
    });
  }
  return server;
}

export async function connectPolis(tools: PolisTool[]): Promise<ToolHost> {
  const client = new Client({ name: 'polis-chat', version: '0.1.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer(tools).connect(b), client.connect(a)]);
  const listed = (await client.listTools()).tools;
  return {
    tools: listed.map((t) => ({
      title: t.title ?? t.name,
      action: t.annotations?.readOnlyHint !== true,
      spec: { type: 'function', function: { name: t.name, description: t.description ?? '', parameters: t.inputSchema } },
    })),
    async call(name, args, signal) {
      // No time limit of its own: an action waits for the user's click, and Stop aborts it.
      const r = await client.callTool({ name, arguments: args }, { signal, timeout: 2 ** 31 - 1 });
      const text = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
      return {
        text: text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)} […coupé : précisez la demande]` : text,
        failed: r.isError === true,
        sources: (r.structuredContent as { sources?: ChatSource[] } | undefined)?.sources ?? [],
      };
    },
  };
}
