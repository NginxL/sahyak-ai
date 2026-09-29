import Anthropic from "@anthropic-ai/sdk";
import type { ChatMessage, ChatModel, ChatRequest, ModelEvent } from "./types.js";

type AnthropicMessage = Anthropic.MessageParam;

export function toAnthropicMessages(messages: ChatMessage[]): AnthropicMessage[] {
  const out: AnthropicMessage[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      out.push({ role: "user", content: m.content });
    } else if (m.role === "assistant") {
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const c of m.toolCalls ?? []) blocks.push({ type: "tool_use", id: c.id, name: c.name, input: c.input });
      out.push({ role: "assistant", content: blocks.length ? blocks : "" });
    } else {
      // Consecutive tool results are grouped into a single user turn, as the Messages API expects.
      const block: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: m.toolCallId, content: m.content };
      const prev = out[out.length - 1];
      if (prev?.role === "user" && Array.isArray(prev.content) && prev.content.every((b) => b.type === "tool_result")) {
        prev.content.push(block);
      } else {
        out.push({ role: "user", content: [block] });
      }
    }
  }
  return out;
}

export class AnthropicChatModel implements ChatModel {
  readonly name: string;
  private client: Anthropic;

  constructor(
    private model: string,
    apiKey?: string,
  ) {
    this.name = `anthropic:${model}`;
    this.client = new Anthropic({ apiKey });
  }

  async *stream(req: ChatRequest): AsyncIterable<ModelEvent> {
    const stream = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: req.maxTokens ?? 1024,
        system: req.system,
        messages: toAnthropicMessages(req.messages),
        tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        stream: true,
      },
      { signal: req.signal },
    );

    const pendingTools = new Map<number, { id: string; name: string; json: string }>();
    let inputTokens = 0;
    let outputTokens = 0;

    for await (const ev of stream) {
      switch (ev.type) {
        case "message_start":
          inputTokens = ev.message.usage.input_tokens;
          break;
        case "content_block_start":
          if (ev.content_block.type === "tool_use") {
            pendingTools.set(ev.index, { id: ev.content_block.id, name: ev.content_block.name, json: "" });
          }
          break;
        case "content_block_delta":
          if (ev.delta.type === "text_delta") yield { type: "text", delta: ev.delta.text };
          else if (ev.delta.type === "input_json_delta") {
            const t = pendingTools.get(ev.index);
            if (t) t.json += ev.delta.partial_json;
          }
          break;
        case "content_block_stop": {
          const t = pendingTools.get(ev.index);
          if (t) {
            pendingTools.delete(ev.index);
            yield { type: "tool_call", call: { id: t.id, name: t.name, input: safeJson(t.json) } };
          }
          break;
        }
        case "message_delta":
          outputTokens = ev.usage.output_tokens;
          break;
      }
    }
    yield { type: "usage", inputTokens, outputTokens };
  }
}

export function safeJson(s: string): Record<string, unknown> {
  if (!s.trim()) return {};
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
