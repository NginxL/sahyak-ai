/**
 * Idempotent schema. Every table is scoped by site_id, so one deployment serves many businesses (multi-tenant).
 * `chunks` carries both a pgvector embedding (semantic search) and a generated tsvector (keyword search)
 * so retrieval can fuse the two (hybrid search).
 */
export function schemaSql(dim: number): string {
  return /* sql */ `
create extension if not exists vector;

create table if not exists sites (
  id               uuid primary key,
  name             text not null,
  description      text not null default '',
  public_key       text not null unique,
  secret_key_hash  text not null unique,
  allowed_origins  text[] not null default '{}',
  whatsapp_number  text,
  created_at       timestamptz not null default now()
);

create table if not exists documents (
  id            uuid primary key,
  site_id       uuid not null references sites(id) on delete cascade,
  title         text not null,
  source_url    text,
  content_hash  text not null,
  created_at    timestamptz not null default now(),
  unique (site_id, content_hash)
);

create table if not exists chunks (
  id           uuid primary key,
  site_id      uuid not null references sites(id) on delete cascade,
  document_id  uuid not null references documents(id) on delete cascade,
  position     int not null,
  content      text not null,
  embedding    vector(${dim}) not null,
  tsv          tsvector generated always as (to_tsvector('english', content)) stored
);
create index if not exists chunks_site_idx on chunks (site_id);
create index if not exists chunks_tsv_idx on chunks using gin (tsv);
create index if not exists chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);

create table if not exists conversations (
  id          uuid primary key,
  site_id     uuid not null references sites(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists conversations_site_idx on conversations (site_id, created_at desc);

create table if not exists messages (
  id               uuid primary key,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  meta             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index if not exists messages_conversation_idx on messages (conversation_id, created_at);

create table if not exists leads (
  id               uuid primary key,
  site_id          uuid not null references sites(id) on delete cascade,
  conversation_id  uuid references conversations(id) on delete set null,
  name             text,
  email            text,
  phone            text,
  interest         text,
  created_at       timestamptz not null default now()
);
create index if not exists leads_site_idx on leads (site_id, created_at desc);
`;
}
