import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // A shared real Postgres database: run files one at a time so schema setup doesn't race.
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
});
