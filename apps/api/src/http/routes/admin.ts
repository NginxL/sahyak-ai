import { Router } from "express";
import { z } from "zod";
import { ingestDocument, ingestUrl } from "../../rag/ingest.js";
import { createSite, updateSite } from "../../repo.js";
import type { AppContext } from "../app.js";
import { HttpError } from "../errors.js";
import { requireSecretKey } from "../middleware.js";

const SiteBody = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  allowedOrigins: z.array(z.string().url().or(z.literal("*"))).max(20).optional(),
  whatsappNumber: z
    .string()
    .regex(/^\+?\d{8,15}$/, "Use digits with country code, e.g. 919876543210")
    .nullable()
    .optional(),
});

const TextBody = z.object({
  title: z.string().trim().min(1).max(300),
  content: z.string().trim().min(1).max(200_000),
  url: z.string().url().optional(),
});

const UrlBody = z.object({
  url: z.string().url(),
  crawl: z.boolean().default(false),
  maxPages: z.number().int().min(1).max(50).default(15),
});

export function adminRouter(ctx: AppContext): Router {
  const router = Router();
  const auth = requireSecretKey(ctx.db);
  const { db } = ctx;

  /** Create a tenant. Protected by ADMIN_TOKEN when it is configured. */
  router.post("/v1/sites", async (req, res, next) => {
    try {
      if (ctx.config.ADMIN_TOKEN && req.header("x-admin-token") !== ctx.config.ADMIN_TOKEN) {
        throw new HttpError(401, "Creating sites requires the x-admin-token header");
      }
      const { site, secretKey } = await createSite(db, SiteBody.parse(req.body));
      res.status(201).json({ site, secretKey, embedSnippet: embedSnippet(ctx.config.publicUrl, site.publicKey) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/site", auth, (req, res) => {
    res.json({ site: req.site, embedSnippet: embedSnippet(ctx.config.publicUrl, req.site!.publicKey), model: ctx.model.name, embedder: ctx.embedder.name });
  });

  router.patch("/v1/site", auth, async (req, res, next) => {
    try {
      res.json({ site: await updateSite(db, req.site!.id, SiteBody.partial().parse(req.body)) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/knowledge/text", auth, async (req, res, next) => {
    try {
      const body = TextBody.parse(req.body);
      const result = await ingestDocument(db, ctx.embedder, req.site!.id, { title: body.title, text: body.content, url: body.url });
      res.status(201).json({ results: [result] });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/knowledge/url", auth, async (req, res, next) => {
    try {
      const body = UrlBody.parse(req.body);
      const results = await ingestUrl(db, ctx.embedder, req.site!.id, body.url, {
        crawl: body.crawl,
        maxPages: body.maxPages,
        allowPrivate: ctx.config.ALLOW_PRIVATE_URLS,
      });
      res.status(201).json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/knowledge", auth, async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `select d.id, d.title, d.source_url as url, d.created_at as "createdAt", count(c.id)::int as chunks
         from documents d left join chunks c on c.document_id = d.id
         where d.site_id = $1 group by d.id order by d.created_at desc`,
        [req.site!.id],
      );
      res.json({ documents: rows });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/knowledge/:id", auth, async (req, res, next) => {
    try {
      const id = z.string().uuid().parse(req.params.id);
      const { rows } = await db.query("delete from documents where id = $1 and site_id = $2 returning id", [id, req.site!.id]);
      if (!rows.length) throw new HttpError(404, "Document not found");
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/leads", auth, async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `select id, name, email, phone, interest, conversation_id as "conversationId", created_at as "createdAt"
         from leads where site_id = $1 order by created_at desc limit 500`,
        [req.site!.id],
      );
      res.json({ leads: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/conversations", auth, async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `select c.id, c.created_at as "createdAt", count(m.id)::int as messages,
                (select content from messages where conversation_id = c.id and role = 'user' order by created_at asc limit 1) as "firstMessage"
         from conversations c left join messages m on m.conversation_id = c.id
         where c.site_id = $1 group by c.id order by c.created_at desc limit 200`,
        [req.site!.id],
      );
      res.json({ conversations: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/conversations/:id", auth, async (req, res, next) => {
    try {
      const id = z.string().uuid().parse(req.params.id);
      const { rows } = await db.query(
        `select m.role, m.content, m.meta, m.created_at as "createdAt" from messages m
         join conversations c on c.id = m.conversation_id
         where c.id = $1 and c.site_id = $2 order by m.created_at asc`,
        [id, req.site!.id],
      );
      res.json({ messages: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/stats", auth, async (req, res, next) => {
    try {
      const { rows } = await db.query(
        `select
           (select count(*)::int from conversations where site_id = $1) as conversations,
           (select count(*)::int from leads where site_id = $1) as leads,
           (select count(*)::int from documents where site_id = $1) as documents,
           (select count(*)::int from chunks where site_id = $1) as chunks,
           (select coalesce(round(avg((m.meta->>'latencyMs')::numeric)), 0)::int
              from messages m join conversations c on c.id = m.conversation_id
              where c.site_id = $1 and m.role = 'assistant') as "avgLatencyMs",
           (select count(*)::int from messages m join conversations c on c.id = m.conversation_id
              where c.site_id = $1 and m.role = 'assistant'
              and m.content ~* '(don''t have that information|जानकारी मेरे पास नहीं)') as "unanswered"`,
        [req.site!.id],
      );
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export const embedSnippet = (publicUrl: string, publicKey: string) =>
  `<script src="${publicUrl}/widget.js" data-site-key="${publicKey}" async></script>`;
