import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { pino, type Logger } from "pino";
import type { Config } from "../config.js";
import type { Db } from "../db/index.js";
import type { ChatModel } from "../llm/types.js";
import type { Embedder } from "../rag/embeddings.js";
import type { Site } from "../repo.js";
import { errorHandler } from "./errors.js";
import { adminRouter } from "./routes/admin.js";
import { chatRouter } from "./routes/chat.js";

declare module "express-serve-static-core" {
  interface Request {
    site?: Site;
    log: Logger;
  }
}

export interface AppContext {
  config: Config;
  db: Db;
  embedder: Embedder;
  model: ChatModel;
  logger: Logger;
}

const API_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const WIDGET_DIST = join(API_ROOT, "../../packages/widget/dist");
const WEB_DIST = join(API_ROOT, "../../apps/web/dist");
const PUBLIC_DIR = join(API_ROOT, "public");

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(cors({ origin: true, maxAge: 600 }));
  app.use(express.json({ limit: "1mb" }));

  let reqId = 0;
  app.use((req, res, next) => {
    const started = Date.now();
    req.log = ctx.logger.child({ reqId: ++reqId });
    res.on("finish", () => {
      if (req.path !== "/health") req.log.info({ method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - started }, "request");
    });
    next();
  });

  app.get("/health", async (_req, res) => {
    await ctx.db.query("select 1");
    res.json({ ok: true, db: ctx.db.kind, model: ctx.model.name, embedder: ctx.embedder.name });
  });

  app.use(chatRouter(ctx));
  app.use(adminRouter(ctx));

  // Embeddable widget (built from packages/widget).
  app.get("/widget.js", (_req, res) => {
    const file = join(WIDGET_DIST, "widget.js");
    if (!existsSync(file)) {
      res.status(404).type("text/plain").send("Widget not built. Run `npm run build -w @sahayak/widget`.");
      return;
    }
    res.setHeader("cache-control", "public, max-age=300");
    res.sendFile(file);
  });

  // Demo business website with the widget embedded: /demo?key=pk_...
  app.get("/demo", async (req, res, next) => {
    try {
      let key = typeof req.query.key === "string" ? req.query.key : undefined;
      if (!key) {
        const { rows } = await ctx.db.query<{ public_key: string }>("select public_key from sites order by created_at asc limit 1");
        key = rows[0]?.public_key;
      }
      if (!key) {
        res.status(404).type("text/plain").send("No site yet. Run `npm run seed` first.");
        return;
      }
      const html = readFileSync(join(PUBLIC_DIR, "demo.html"), "utf8")
        .replaceAll("__SITE_KEY__", key.replace(/[^\w-]/g, ""))
        .replaceAll("__PUBLIC_URL__", ctx.config.publicUrl);
      res.type("html").send(html);
    } catch (err) {
      next(err);
    }
  });

  // Dashboard SPA (built from apps/web).
  if (existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!v1\/|health).*/, (_req, res) => res.sendFile(join(WEB_DIST, "index.html")));
  }

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);
  return app;
}

export function createLogger(config: Config): Logger {
  return pino({
    level: config.NODE_ENV === "test" ? "silent" : config.LOG_LEVEL,
    redact: ["req.headers.authorization", "*.email", "*.phone"],
    ...(config.NODE_ENV === "development" ? { transport: { target: "pino-pretty", options: { colorize: true } } } : {}),
  });
}
