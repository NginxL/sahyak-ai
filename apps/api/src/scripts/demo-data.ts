import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "../db/index.js";
import type { Embedder } from "../rag/embeddings.js";
import { ingestDocument } from "../rag/ingest.js";
import { createSite } from "../repo.js";

export const DEMO_DIR = fileURLToPath(new URL("../../../../data/demo", import.meta.url));
export const DEMO_SITE = {
  name: "Muskaan Dental Care",
  description: "A family dental clinic in Sector 56, Gurugram (fictional demo business).",
  whatsappNumber: "919810012345",
  allowedOrigins: [] as string[],
};

/** Create the demo tenant and ingest every markdown file in data/demo. */
export async function seedDemo(db: Db, embedder: Embedder) {
  await db.query("delete from sites where name = $1", [DEMO_SITE.name]);
  const { site, secretKey } = await createSite(db, DEMO_SITE);
  const files = readdirSync(DEMO_DIR).filter((f) => f.endsWith(".md")).sort();
  const results = [];
  for (const file of files) {
    const text = readFileSync(join(DEMO_DIR, file), "utf8");
    const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file;
    results.push(await ingestDocument(db, embedder, site.id, { title, text, url: `https://demo.muskaandental.example/${file.replace(/\.md$/, "")}` }));
  }
  return { site, secretKey, results };
}
