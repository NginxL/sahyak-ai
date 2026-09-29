import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Db } from "./db/index.js";

export interface Site {
  id: string;
  name: string;
  description: string;
  publicKey: string;
  allowedOrigins: string[];
  whatsappNumber: string | null;
  createdAt: string;
}

interface SiteRow {
  id: string;
  name: string;
  description: string;
  public_key: string;
  allowed_origins: string[];
  whatsapp_number: string | null;
  created_at: string | Date;
}

const toSite = (r: SiteRow): Site => ({
  id: r.id,
  name: r.name,
  description: r.description,
  publicKey: r.public_key,
  allowedOrigins: r.allowed_origins ?? [],
  whatsappNumber: r.whatsapp_number,
  createdAt: new Date(r.created_at).toISOString(),
});

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const newKey = (prefix: "pk" | "sk") => `${prefix}_${randomBytes(18).toString("base64url")}`;

export interface SiteInput {
  name: string;
  description?: string;
  allowedOrigins?: string[];
  whatsappNumber?: string | null;
}

/** Creates a tenant. The secret key is returned once and only its SHA-256 hash is stored. */
export async function createSite(db: Db, input: SiteInput, fixedSecretKey?: string): Promise<{ site: Site; secretKey: string }> {
  const secretKey = fixedSecretKey ?? newKey("sk");
  const { rows } = await db.query<SiteRow>(
    `insert into sites (id, name, description, public_key, secret_key_hash, allowed_origins, whatsapp_number)
     values ($1, $2, $3, $4, $5, $6, $7) returning *`,
    [randomUUID(), input.name, input.description ?? "", newKey("pk"), hashKey(secretKey), input.allowedOrigins ?? [], input.whatsappNumber ?? null],
  );
  return { site: toSite(rows[0]!), secretKey };
}

export async function updateSite(db: Db, id: string, input: Partial<SiteInput>): Promise<Site> {
  const { rows } = await db.query<SiteRow>(
    `update sites set
       name = coalesce($2, name),
       description = coalesce($3, description),
       allowed_origins = coalesce($4, allowed_origins),
       whatsapp_number = case when $5::boolean then $6 else whatsapp_number end
     where id = $1 returning *`,
    [id, input.name ?? null, input.description ?? null, input.allowedOrigins ?? null, input.whatsappNumber !== undefined, input.whatsappNumber ?? null],
  );
  return toSite(rows[0]!);
}

export async function findSiteByPublicKey(db: Db, key: string): Promise<Site | null> {
  const { rows } = await db.query<SiteRow>("select * from sites where public_key = $1", [key]);
  return rows[0] ? toSite(rows[0]) : null;
}

export async function findSiteBySecretKey(db: Db, key: string): Promise<Site | null> {
  const { rows } = await db.query<SiteRow>("select * from sites where secret_key_hash = $1", [hashKey(key)]);
  return rows[0] ? toSite(rows[0]) : null;
}

export async function ensureConversation(db: Db, siteId: string, conversationId?: string): Promise<string> {
  if (conversationId) {
    const { rows } = await db.query("select id from conversations where id = $1 and site_id = $2", [conversationId, siteId]);
    if (rows[0]) return conversationId;
  }
  const id = randomUUID();
  await db.query("insert into conversations (id, site_id) values ($1, $2)", [id, siteId]);
  return id;
}

export async function recentMessages(db: Db, conversationId: string, limit = 10) {
  const { rows } = await db.query<{ role: "user" | "assistant"; content: string }>(
    `select role, content from (
       select role, content, created_at from messages where conversation_id = $1 order by created_at desc limit $2
     ) m order by created_at asc`,
    [conversationId, limit],
  );
  return rows;
}

export async function saveMessage(db: Db, conversationId: string, role: "user" | "assistant", content: string, meta: object = {}) {
  await db.query(
    "insert into messages (id, conversation_id, role, content, meta, created_at) values ($1, $2, $3, $4, $5, clock_timestamp())",
    [randomUUID(), conversationId, role, content, JSON.stringify(meta)],
  );
}

export interface LeadInput {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  interest?: string | null;
}

export async function saveLead(db: Db, siteId: string, conversationId: string | null, lead: LeadInput) {
  const id = randomUUID();
  await db.query(
    "insert into leads (id, site_id, conversation_id, name, email, phone, interest) values ($1, $2, $3, $4, $5, $6, $7)",
    [id, siteId, conversationId, lead.name ?? null, lead.email ?? null, lead.phone ?? null, lead.interest ?? null],
  );
  return id;
}
