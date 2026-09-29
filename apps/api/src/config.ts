import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  PUBLIC_URL: z.string().url().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.string().default("info"),

  /** Postgres connection string. When omitted, an embedded PGlite (Postgres in WASM) database is used. */
  DATABASE_URL: z.string().optional(),
  /** Where embedded PGlite stores data. Use "memory://" for an ephemeral database. */
  PGLITE_DIR: z.string().default(".data/pglite"),

  /** Required to create new sites when set. Leave empty for local development. */
  ADMIN_TOKEN: z.string().optional(),

  LLM_PROVIDER: z.enum(["mock", "anthropic", "openai"]).optional(),
  LLM_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  /** Any OpenAI-compatible endpoint: Gemini, Groq, Together, Ollama, vLLM... */
  OPENAI_BASE_URL: z.string().url().optional(),

  EMBEDDING_PROVIDER: z.enum(["local", "openai"]).default("local"),
  EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  EMBEDDING_DIM: z.coerce.number().int().min(64).max(4096).default(768),

  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  /** Max visitor messages per site per UTC day (0 = unlimited). Caps LLM spend on public demos. */
  DAILY_MESSAGE_LIMIT: z.coerce.number().int().min(0).default(0),

  /** Seed the demo clinic on startup if it doesn't exist (for ephemeral hosts like Render's free tier). */
  SEED_DEMO: z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1"),
  /** Fixed dashboard key for the seeded demo site, so it survives restarts. Must look like sk_... */
  DEMO_SECRET_KEY: z
    .string()
    .regex(/^sk_[\w-]{16,}$/, "DEMO_SECRET_KEY must start with sk_ and have at least 16 more letters, digits, _ or -")
    .optional(),
  /** Set automatically by Render; used as PUBLIC_URL when that isn't set. */
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  MAX_AGENT_STEPS: z.coerce.number().int().min(1).max(8).default(4),
  /** Allow ingesting URLs that resolve to private/loopback addresses (dev only). */
  ALLOW_PRIVATE_URLS: z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1"),
});

export type Config = z.infer<typeof EnvSchema> & {
  llmProvider: "mock" | "anthropic" | "openai";
  publicUrl: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Treat empty strings (e.g. `KEY=` in .env or docker-compose) as unset.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ""));
  const parsed = EnvSchema.parse(cleaned);
  const llmProvider =
    parsed.LLM_PROVIDER ??
    (parsed.ANTHROPIC_API_KEY ? "anthropic" : parsed.OPENAI_API_KEY ? "openai" : "mock");
  return {
    ...parsed,
    llmProvider,
    publicUrl: (parsed.PUBLIC_URL ?? parsed.RENDER_EXTERNAL_URL ?? `http://localhost:${parsed.PORT}`).replace(/\/$/, ""),
  };
}
