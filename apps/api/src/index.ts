import { loadConfig } from "./config.js";
import { createDb } from "./db/index.js";
import { createApp, createLogger } from "./http/app.js";
import { createChatModel } from "./llm/index.js";
import { createEmbedder } from "./rag/embeddings.js";
import { ensureDemo } from "./scripts/demo-data.js";

const config = loadConfig();
const logger = createLogger(config);
const db = await createDb(config);
const model = createChatModel(config);
const embedder = createEmbedder(config);

if (config.SEED_DEMO) {
  const seeded = await ensureDemo(db, embedder, { secretKey: config.DEMO_SECRET_KEY });
  if (seeded) {
    logger.info(
      { publicKey: seeded.site.publicKey, chunks: seeded.results.reduce((n, r) => n + r.chunks, 0) },
      config.DEMO_SECRET_KEY ? "Seeded demo site (dashboard key: DEMO_SECRET_KEY)" : `Seeded demo site. Dashboard key: ${seeded.secretKey}`,
    );
  }
}

const app = createApp({ config, db, embedder, model, logger });
const server = app.listen(config.PORT, () => {
  logger.info(
    { port: config.PORT, db: db.kind, model: model.name, embedder: embedder.name },
    `Sahayak AI running: dashboard ${config.publicUrl} · demo ${config.publicUrl}/demo`,
  );
});

const shutdown = (signal: string) => {
  logger.info({ signal }, "shutting down");
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
