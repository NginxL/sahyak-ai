import { z } from "zod";
import type { Db } from "../db/index.js";
import type { ToolSpec } from "../llm/types.js";
import type { Embedder } from "../rag/embeddings.js";
import { retrieve } from "../rag/retrieve.js";
import { saveLead, type Site } from "../repo.js";
import { formatDocuments } from "./prompt.js";

export interface ToolContext {
  db: Db;
  embedder: Embedder;
  site: Site;
  conversationId: string;
}

export interface ToolResult {
  /** Returned to the model. */
  content: string;
  /** Surfaced to the client (widget/dashboard), e.g. a WhatsApp link. */
  data?: Record<string, unknown>;
}

interface Tool {
  spec: ToolSpec;
  run(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

const LeadSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    email: z.string().trim().email().max(200).optional(),
    phone: z
      .string()
      .transform((p) => p.replace(/[^\d+]/g, ""))
      .pipe(z.string().regex(/^\+?\d{8,15}$/, "invalid phone"))
      .optional(),
    interest: z.string().trim().max(500).optional(),
  })
  .refine((l) => l.email || l.phone, { message: "An email or phone number is required" });

const tools: Tool[] = [
  {
    spec: {
      name: "search_knowledge_base",
      description: "Search the business's website content for information relevant to a query.",
      parameters: { type: "object", properties: { query: { type: "string", description: "What to look up" } }, required: ["query"] },
    },
    async run(input, ctx) {
      const query = String(input.query ?? "").slice(0, 300);
      const chunks = await retrieve(ctx.db, ctx.embedder, ctx.site.id, query, { k: 4 });
      return { content: formatDocuments(chunks), data: { results: chunks.length } };
    },
  },
  {
    spec: {
      name: "capture_lead",
      description: "Save a visitor's contact details so the business can follow up. Requires an email or phone number.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string", description: "Phone number, ideally with country code" },
          interest: { type: "string", description: "What the visitor wants, in one line" },
        },
      },
    },
    async run(input, ctx) {
      const cleaned = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== ""));
      const parsed = LeadSchema.safeParse(cleaned);
      if (!parsed.success) {
        return { content: JSON.stringify({ ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") }) };
      }
      const leadId = await saveLead(ctx.db, ctx.site.id, ctx.conversationId, parsed.data);
      return { content: JSON.stringify({ ok: true, message: "Lead saved. The team will follow up." }), data: { leadId } };
    },
  },
  {
    spec: {
      name: "whatsapp_handoff",
      description: "Give the visitor a WhatsApp link to continue with a human from the business team.",
      parameters: {
        type: "object",
        properties: { summary: { type: "string", description: "One-line summary of what the visitor needs" } },
        required: ["summary"],
      },
    },
    async run(input, ctx) {
      const number = ctx.site.whatsappNumber?.replace(/\D/g, "");
      if (!number) return { content: JSON.stringify({ ok: false, message: "WhatsApp is not set up for this business. Offer to take their phone number instead." }) };
      const text = `Hi ${ctx.site.name}! ${String(input.summary ?? "").slice(0, 300)}`;
      const link = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
      return { content: JSON.stringify({ ok: true, link }), data: { link } };
    },
  },
];

export const toolSpecs = (site: Site): ToolSpec[] =>
  tools.map((t) => t.spec).filter((s) => s.name !== "whatsapp_handoff" || Boolean(site.whatsappNumber));

export async function runTool(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const tool = tools.find((t) => t.spec.name === name);
  if (!tool) return { content: JSON.stringify({ ok: false, error: `Unknown tool ${name}` }) };
  try {
    return await tool.run(input, ctx);
  } catch (err) {
    return { content: JSON.stringify({ ok: false, error: (err as Error).message }) };
  }
}
