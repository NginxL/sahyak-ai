import { Router } from "express";
import { z } from "zod";
import { runAgent, type Source } from "../../agent/agent.js";
import { ensureConversation, recentMessages, saveMessage } from "../../repo.js";
import type { AppContext } from "../app.js";
import { dailyCap, rateLimit, requirePublicKey } from "../middleware.js";

const ChatBody = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().optional(),
  stream: z.boolean().default(true),
});

export function chatRouter(ctx: AppContext): Router {
  const router = Router();

  /**
   * POST /v1/chat: the endpoint the widget calls.
   * Streams Server-Sent Events: conversation, sources, text (token deltas), tool, done | error.
   * Send `"stream": false` to get a single JSON response instead.
   */
  router.post("/v1/chat", requirePublicKey(ctx.db), rateLimit(ctx.config.RATE_LIMIT_PER_MINUTE), dailyCap(ctx.config.DAILY_MESSAGE_LIMIT), async (req, res, next) => {
    let streaming = false;
    try {
      const body = ChatBody.parse(req.body);
      const site = req.site!;
      const conversationId = await ensureConversation(ctx.db, site.id, body.conversationId);
      const history = await recentMessages(ctx.db, conversationId, 10);
      await saveMessage(ctx.db, conversationId, "user", body.message);

      const abort = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) abort.abort();
      });

      streaming = body.stream;
      const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      if (streaming) {
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        });
        send("conversation", { conversationId });
      }

      let answer = "";
      let sources: Source[] = [];
      const toolsUsed: { name: string; ok: boolean; data?: Record<string, unknown> }[] = [];
      let done: Record<string, unknown> = {};

      for await (const ev of runAgent({
        db: ctx.db,
        embedder: ctx.embedder,
        model: ctx.model,
        site,
        conversationId,
        history,
        message: body.message,
        maxSteps: ctx.config.MAX_AGENT_STEPS,
        signal: abort.signal,
      })) {
        if (ev.type === "text") answer += ev.delta;
        else if (ev.type === "sources") sources = ev.sources;
        else if (ev.type === "tool") toolsUsed.push({ name: ev.name, ok: ev.ok, data: ev.data });
        else if (ev.type === "done") done = ev;
        if (streaming) send(ev.type, ev);
      }

      await saveMessage(ctx.db, conversationId, "assistant", answer, {
        sources: sources.map((s) => ({ title: s.title, url: s.url })),
        tools: toolsUsed,
        usage: done.usage,
        latencyMs: done.latencyMs,
        model: done.model,
      });
      req.log.info({ site: site.id, conversationId, latencyMs: done.latencyMs, tools: toolsUsed.map((t) => t.name) }, "chat completed");

      if (streaming) res.end();
      else res.json({ conversationId, answer, sources, tools: toolsUsed, ...done });
    } catch (err) {
      if (streaming && res.headersSent) {
        req.log.error({ err }, "chat stream failed");
        res.write(`event: error\ndata: ${JSON.stringify({ error: "The assistant is unavailable right now. Please try again." })}\n\n`);
        res.end();
      } else next(err);
    }
  });

  return router;
}
