import type { Config } from "../config.js";
import { AnthropicChatModel } from "./anthropic.js";
import { MockChatModel } from "./mock.js";
import { OpenAIChatModel } from "./openai.js";
import type { ChatModel } from "./types.js";

export const DEFAULT_MODELS = {
  anthropic: "claude-haiku-4-5",
  openai: "gpt-4.1-mini",
} as const;

export function createChatModel(config: Config): ChatModel {
  switch (config.llmProvider) {
    case "anthropic":
      return new AnthropicChatModel(config.LLM_MODEL ?? DEFAULT_MODELS.anthropic, config.ANTHROPIC_API_KEY);
    case "openai":
      return new OpenAIChatModel(config.LLM_MODEL ?? DEFAULT_MODELS.openai, config.OPENAI_API_KEY, config.OPENAI_BASE_URL);
    default:
      return new MockChatModel();
  }
}

export type { ChatModel } from "./types.js";
