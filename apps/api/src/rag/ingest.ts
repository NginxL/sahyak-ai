import { createHash, randomUUID } from "node:crypto";
import type { Db } from "../db/index.js";
import { chunkText } from "./chunker.js";
import { toPgVector, type Embedder } from "./embeddings.js";
import { extractFromHtml } from "./extract.js";
import { fetchPage } from "./fetcher.js";

export interface IngestResult {
  documentId: string;
  title: string;
  url: string | null;
  chunks: number;
  skipped: boolean;
}

/**
 * Chunk → embed → store one document. Idempotent: identical content is skipped via a content hash,
 * and re-ingesting a URL whose content changed replaces the old version.
 */
export async function ingestDocument(
  db: Db,
  embedder: Embedder,
  siteId: string,
  doc: { title: string; text: string; url?: string | null },
): Promise<IngestResult> {
  const url = doc.url ?? null;
  const hash = createHash("sha256").update(doc.text).digest("hex");
  const existing = await db.query<{ id: string }>(
    "select id from documents where site_id = $1 and content_hash = $2",
    [siteId, hash],
  );
  if (existing.rows[0]) return { documentId: existing.rows[0].id, title: doc.title, url, chunks: 0, skipped: true };

  const pieces = chunkText(doc.text);
  if (!pieces.length) return { documentId: "", title: doc.title, url, chunks: 0, skipped: true };
  const embeddings = await embedder.embed(pieces);

  if (url) await db.query("delete from documents where site_id = $1 and source_url = $2", [siteId, url]);
  const documentId = randomUUID();
  await db.query(
    "insert into documents (id, site_id, title, source_url, content_hash) values ($1, $2, $3, $4, $5)",
    [documentId, siteId, doc.title.slice(0, 300), url, hash],
  );

  // Batched multi-row insert: one round trip per 50 chunks.
  for (let i = 0; i < pieces.length; i += 50) {
    const batch = pieces.slice(i, i + 50);
    const values: string[] = [];
    const params: unknown[] = [];
    batch.forEach((content, j) => {
      const p = params.length;
      values.push(`($${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}, $${p + 5}, $${p + 6}::vector)`);
      params.push(randomUUID(), siteId, documentId, i + j, content, toPgVector(embeddings[i + j]!));
    });
    await db.query(
      `insert into chunks (id, site_id, document_id, position, content, embedding) values ${values.join(", ")}`,
      params,
    );
  }
  return { documentId, title: doc.title, url, chunks: pieces.length, skipped: false };
}

/** Fetch a URL (optionally crawling same-origin links, breadth-first) and ingest every page. */
export async function ingestUrl(
  db: Db,
  embedder: Embedder,
  siteId: string,
  startUrl: string,
  { crawl = false, maxPages = 20, allowPrivate = false } = {},
): Promise<IngestResult[]> {
  const origin = new URL(startUrl).origin;
  const queue = [startUrl];
  const seen = new Set<string>();
  const results: IngestResult[] = [];

  while (queue.length && results.length < (crawl ? maxPages : 1)) {
    const next = queue.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    try {
      const page = await fetchPage(next, { allowPrivate });
      const extracted = page.contentType.includes("html")
        ? extractFromHtml(page.html, page.url)
        : { title: page.url, text: page.html, links: [] };
      results.push(await ingestDocument(db, embedder, siteId, { title: extracted.title, text: extracted.text, url: page.url }));
      if (crawl) {
        for (const link of extracted.links) {
          if (link.startsWith(origin) && !seen.has(link) && !/\.(pdf|jpe?g|png|gif|webp|zip|mp4)$/i.test(link)) queue.push(link);
        }
      }
    } catch (err) {
      // The first page must succeed; while crawling, later pages that fail are skipped.
      if (!crawl || next === startUrl) throw err;
    }
  }
  return results;
}
