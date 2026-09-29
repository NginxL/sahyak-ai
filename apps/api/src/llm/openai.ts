import OpenAI from "openai";
import { safeJson } from "./anthropic.js";
import type { ChatMessage, ChatModel, ChatRequest, ModelEvent } from "./types.js";

type OAIMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

export function toOpenAIMessages(system: string, messages: ChatMessage[]): OAIMessage[] {
  const out: OAIMessage[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "assistant") {
      out.push({
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function" as const,
                function: { name: c.name, arguments: JSON.stringify(c.input) },
              })),
            }
          : {}),
      });
    } else out.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
  }
  return out;
}

/**
 * Works with any OpenAI-compatible Chat Completions endpoint:
 * OpenAI, Google Gemini (OpenAI-compatible endpoint), Groq, Together, Ollama, vLLM.
 */
export class OpenAIChatModel implements ChatModel {
  readonly name: string;
  private client: OpenAI;

  constructor(
    private model: string,
    apiKey?: string,
    baseURL?: string,
  ) {
    this.name = `openai:${model}`;
    this.client = new OpenAI({ apiKey, baseURL });
  }

  async *stream(req: ChatRequest): AsyncIterable<ModelEvent> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        max_tokens: req.maxTokens ?? 1024,
        messages: toOpenAIMessages(req.system, req.messages),
        ...(req.tools.length
          ? { tools: req.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } })) }
          : {}),
        stream: true,
        stream_options: { include_usage: true },
      },
      { signal: req.signal },
    );

    const pending = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (delta?.content) yield { type: "text", delta: delta.content };
      for (const tc of delta?.tool_calls ?? []) {
        const t = pending.get(tc.index) ?? { id: "", name: "", args: "" };
        if (tc.id) t.id = tc.id;
        if (tc.function?.name) t.name += tc.function.name;
        if (tc.function?.arguments) t.args += tc.function.arguments;
        pending.set(tc.index, t);
      }
      if (chunk.usage) {
        yield { type: "usage", inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens };
      }
    }
    for (const [i, t] of [...pending.entries()].sort(([a], [b]) => a - b)) {
      yield { type: "tool_call", call: { id: t.id || `call_${i}`, name: t.name, input: safeJson(t.args) } };
    }
  }
}
