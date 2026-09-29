import { loadConfig } from "../src/config.js";
import { createDb } from "../src/db/index.js";
import { createApp, createLogger } from "../src/http/app.js";
import { MockChatModel } from "../src/llm/mock.js";
import { LocalHashEmbedder } from "../src/rag/embeddings.js";

/**
 * Tests run against embedded PGlite by default. Set TEST_DATABASE_URL to run the exact same suite
 * against a real Postgres + pgvector server (CI does both).
 */
export async function createTestApp(env: Record<string, string> = {}) {
  const config = loadConfig({ NODE_ENV: "test", PGLITE_DIR: "memory://", RATE_LIMIT_PER_MINUTE: "100", ...env });
  const db = await createDb({ ...config, DATABASE_URL: process.env.TEST_DATABASE_URL || undefined });
  const embedder = new LocalHashEmbedder(config.EMBEDDING_DIM);
  const model = new MockChatModel();
  const app = createApp({ config, db, embedder, model, logger: createLogger(config) });
  return { app, db, embedder, config };
}

/** Parse a Server-Sent Events body into [{event, data}]. */
export function parseSse(body: string) {
  return body
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const event = block.match(/^event: (.+)$/m)?.[1] ?? "message";
      const data = block.match(/^data: (.+)$/m)?.[1];
      return { event, data: data ? JSON.parse(data) : null };
    });
}
