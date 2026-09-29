import type { Config } from "../config.js";
import { schemaSql } from "./schema.js";

export interface QueryResult<T> {
  rows: T[];
}

/**
 * Minimal database interface shared by node-postgres (production) and PGlite (dev/tests).
 * Both speak real Postgres SQL, so every query, index and pgvector operator is identical.
 */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  readonly kind: "postgres" | "pglite";
}

export async function createDb(config: Pick<Config, "DATABASE_URL" | "PGLITE_DIR" | "EMBEDDING_DIM">): Promise<Db> {
  const db = config.DATABASE_URL ? await createPostgres(config.DATABASE_URL) : await createPglite(config.PGLITE_DIR);
  await db.exec(schemaSql(config.EMBEDDING_DIM));
  return db;
}

async function createPostgres(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return {
    kind: "postgres",
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return { rows: res.rows as T[] };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    },
  };
}

async function createPglite(dir: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { vector } = await import("@electric-sql/pglite-pgvector");
  if (dir !== "memory://") {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(dir, { recursive: true });
  }
  const pglite = new PGlite({ ...(dir === "memory://" ? {} : { dataDir: dir }), extensions: { vector } });
  return {
    kind: "pglite",
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pglite.query<T>(sql, params);
      return { rows: res.rows };
    },
    async exec(sql: string) {
      await pglite.exec(sql);
    },
    async close() {
      await pglite.close();
    },
  };
}
