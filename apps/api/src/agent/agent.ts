import type { Db } from "../db/index.js";
import type { ChatMessage, ChatModel, ToolCall } from "../llm/types.js";
import type { Embedder } from "../rag/embeddings.js";
import { retrieve } from "../rag/retrieve.js";
import type { Site } from "../repo.js";
import { buildSystemPrompt } from "./prompt.js";
import { runTool, toolSpecs } from "./tools.js";

export interface Source {
  index: number;
  title: string;
  url: string | null;
  snippet: string;
}

export type AgentEvent =
  | { type: "sources"; sources: Source[] }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; input: Record<string, unknown>; ok: boolean; data?: Record<string, unknown> }
  | { type: "done"; usage: { inputTokens: number; outputTokens: number }; latencyMs: number; steps: number; model: string };

export interface AgentInput {
  db: Db;
  embedder: Embedder;
  model: ChatModel;
  site: Site;
  conversationId: string;
  history: { role: "user" | "assistant"; content: string }[];
  message: string;
  maxSteps?: number;
  signal?: AbortSignal;
}

/**
 * Retrieval-augmented, tool-using agent loop.
 * 1. Hybrid-retrieve context for the visitor's message and emit it as citable sources.
 * 2. Stream the model's answer. If it requests tools, run them, feed results back, and repeat
 *    (bounded by maxSteps so a confused model cannot loop forever).
 */
export async function* runAgent(input: AgentInput): AsyncGenerator<AgentEvent> {
  const started = Date.now();
  const chunks = await retrieve(input.db, input.embedder, input.site.id, input.message, { k: 5 });
  yield {
    type: "sources",
    sources: chunks.map((c, i) => ({ index: i + 1, title: c.title, url: c.url, snippet: c.content.replace(/^#+\s*/gm, "").replace(/\s+/g, " ").trim().slice(0, 220) })),
  };

  const system = buildSystemPrompt(input.site, chunks);
  const tools = toolSpecs(input.site);
  const messages: ChatMessage[] = [...input.history, { role: "user", content: input.message }];
  const usage = { inputTokens: 0, outputTokens: 0 };
  const maxSteps = input.maxSteps ?? 4;
  let step = 0;

  while (step < maxSteps) {
    step++;
    let text = "";
    const calls: ToolCall[] = [];
    // On the final step, withhold tools so the model must answer in text.
    const stepTools = step === maxSteps ? [] : tools;

    for await (const ev of input.model.stream({ system, messages, tools: stepTools, signal: input.signal })) {
      if (ev.type === "text") {
        text += ev.delta;
        yield ev;
      } else if (ev.type === "tool_call") {
        calls.push(ev.call);
      } else {
        usage.inputTokens += ev.inputTokens;
        usage.outputTokens += ev.outputTokens;
      }
    }

    if (!calls.length) break;
    messages.push({ role: "assistant", content: text, toolCalls: calls });
    for (const call of calls) {
      const result = await runTool(call.name, call.input, {
        db: input.db,
        embedder: input.embedder,
        site: input.site,
        conversationId: input.conversationId,
      });
      const ok = !result.content.includes('"ok":false');
      yield { type: "tool", name: call.name, input: call.input, ok, data: result.data };
      messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: result.content });
    }
  }

  yield { type: "done", usage, latencyMs: Date.now() - started, steps: step, model: input.model.name };
}
