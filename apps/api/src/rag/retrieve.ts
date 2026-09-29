import type { Db } from "../db/index.js";
import { toPgVector, words, type Embedder } from "./embeddings.js";

export interface RetrievedChunk {
  id: string;
  documentId: string;
  title: string;
  url: string | null;
  content: string;
  score: number;
  vectorRank: number | null;
  keywordRank: number | null;
}

const RRF_K = 60;

/**
 * Hybrid retrieval: pgvector cosine search + Postgres full-text search, merged with
 * Reciprocal Rank Fusion (score = Σ 1/(60 + rank)). Keyword search rescues exact terms that
 * embeddings blur (prices, phone numbers, product codes); vectors rescue paraphrases.
 */
export async function retrieve(
  db: Db,
  embedder: Embedder,
  siteId: string,
  query: string,
  { k = 5, candidates = 20 }: { k?: number; candidates?: number } = {},
): Promise<RetrievedChunk[]> {
  const [embedding] = await embedder.embed([query]);
  if (!embedding) return [];
  const terms = [...new Set(words(query))].slice(0, 16);
  const tsQuery = terms.join(" | ");

  const keywordCte = terms.length
    ? `kw as (
        select c.id, row_number() over (order by ts_rank(c.tsv, q) desc) as r
        from chunks c, to_tsquery('english', $3) q
        where c.site_id = $1 and c.tsv @@ q
        order by ts_rank(c.tsv, q) desc
        limit $4
      )`
    : `kw as (select null::uuid as id, null::bigint as r where false)`;

  const sql = `
    with vec as (
      select c.id, row_number() over (order by c.embedding <=> $2::vector) as r
      from chunks c
      where c.site_id = $1
      order by c.embedding <=> $2::vector
      limit $4
    ),
    ${keywordCte}
    select c.id, c.document_id, c.content, d.title, d.source_url,
           vec.r as vector_rank, kw.r as keyword_rank,
           coalesce(1.0 / (${RRF_K} + vec.r), 0) + coalesce(1.0 / (${RRF_K} + kw.r), 0) as score
    from chunks c
    join documents d on d.id = c.document_id
    left join vec on vec.id = c.id
    left join kw on kw.id = c.id
    where vec.id is not null or kw.id is not null
    order by score desc, c.position asc
    limit $5`;

  const params: unknown[] = [siteId, toPgVector(embedding), terms.length ? tsQuery : null, candidates, k];
  const { rows } = await db.query<{
    id: string;
    document_id: string;
    content: string;
    title: string;
    source_url: string | null;
    vector_rank: string | number | null;
    keyword_rank: string | number | null;
    score: string | number;
  }>(sql, params);

  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    title: r.title,
    url: r.source_url,
    content: r.content,
    score: Number(r.score),
    vectorRank: r.vector_rank == null ? null : Number(r.vector_rank),
    keywordRank: r.keyword_rank == null ? null : Number(r.keyword_rank),
  }));
}
