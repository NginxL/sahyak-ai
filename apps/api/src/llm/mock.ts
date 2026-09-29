import { tokenize } from "../rag/embeddings.js";
import type { ChatModel, ChatRequest, ModelEvent } from "./types.js";

const DEVANAGARI = /[ऀ-ॿ]/;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/;
/** Sentence end, but not after abbreviations like "Dr." or "No.". */
const SENTENCE_BOUNDARY = /(?<!\b(?:Dr|Mr|Mrs|Ms|St|No|Sr|Jr|Rs|approx|etc)\.)(?<=[.!?।])\s+/;
const HANDOFF = /\b(whats\s?app|human|real person|agent|talk to (someone|a person)|call me|baat karni)\b|बात/i;

interface ParsedDoc {
  index: number;
  title: string;
  content: string;
}

export function parseDocuments(system: string): ParsedDoc[] {
  const docs: ParsedDoc[] = [];
  const re = /<document index="(\d+)" title="([^"]*)"[^>]*>\n?([\s\S]*?)\n?<\/document>/g;
  for (const m of system.matchAll(re)) docs.push({ index: Number(m[1]), title: m[2] ?? "", content: m[3] ?? "" });
  return docs;
}

/**
 * Deterministic, offline "model". It follows the same protocol as real providers (streams text,
 * calls tools, answers from retrieved documents with citations) so the whole product works with
 * zero API keys, and tests and evals are reproducible in CI.
 */
export class MockChatModel implements ChatModel {
  readonly name = "mock:extractive";

  async *stream(req: ChatRequest): AsyncIterable<ModelEvent> {
    const last = req.messages[req.messages.length - 1];
    const lastUser = [...req.messages].reverse().find((m) => m.role === "user");
    const userText = lastUser?.role === "user" ? lastUser.content : "";
    const hindi = DEVANAGARI.test(userText);
    const toolNames = new Set(req.tools.map((t) => t.name));

    // After a tool ran, summarise its result for the visitor.
    if (last?.role === "tool") {
      const result = safeParse(last.content);
      if (last.name === "whatsapp_handoff" && typeof result.link === "string") {
        yield* words(hindi ? `आप यहाँ WhatsApp पर हमारी टीम से बात कर सकते हैं: ${result.link}` : `You can continue with our team on WhatsApp here: ${result.link}`);
      } else if (last.name === "capture_lead" && result.ok) {
        yield* words(hindi ? "धन्यवाद! हमारी टीम जल्द ही आपसे संपर्क करेगी।" : "Thank you! I've shared your details with our team and they'll get in touch shortly.");
      } else {
        yield* words(String(result.message ?? result.error ?? "Done."));
      }
      yield { type: "usage", inputTokens: 0, outputTokens: 0 };
      return;
    }

    const email = userText.match(EMAIL)?.[0];
    const phone = userText.match(PHONE)?.[0]?.replace(/[\s-]/g, "");
    if ((email || phone) && toolNames.has("capture_lead")) {
      const name = extractName(userText);
      yield {
        type: "tool_call",
        call: { id: `mock_${Date.now()}`, name: "capture_lead", input: { name, email, phone, interest: userText.slice(0, 200) } },
      };
      return;
    }
    if (HANDOFF.test(userText) && toolNames.has("whatsapp_handoff")) {
      yield { type: "tool_call", call: { id: `mock_${Date.now()}`, name: "whatsapp_handoff", input: { summary: userText.slice(0, 300) } } };
      return;
    }

    const answer = extractiveAnswer(userText, parseDocuments(req.system));
    if (answer) {
      yield* words(answer);
    } else {
      yield* words(
        hindi
          ? "माफ़ कीजिए, इसकी जानकारी मेरे पास नहीं है। अगर आप अपना फ़ोन नंबर साझा करें तो हमारी टीम आपकी मदद करेगी।"
          : "I'm sorry, I don't have that information. If you share your phone number or email, our team will get back to you.",
      );
    }
    yield { type: "usage", inputTokens: 0, outputTokens: 0 };
  }
}

interface Sentence {
  text: string;
  tokens: string[];
  order: number;
}

interface Section {
  doc: number;
  heading: string[];
  sentences: Sentence[];
}

/** 1 for an exact token match, 0.7 when one word is a prefix of the other ("implant" / "implantologist"). */
function matchStrength(q: string, tokens: string[]): number {
  if (tokens.includes(q)) return 1;
  if (q.length >= 4 && tokens.some((t) => t.length >= 4 && (t.startsWith(q) || q.startsWith(t)))) return 0.7;
  return 0;
}

function toSections(docs: ParsedDoc[]): Section[] {
  const sections: Section[] = [];
  let order = 0;
  for (const d of docs) {
    let current: Section = { doc: d.index, heading: [], sentences: [] };
    sections.push(current);
    for (const line of d.content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^#{1,6}\s/.test(trimmed)) {
        current = { doc: d.index, heading: tokenize(trimmed), sentences: [] };
        sections.push(current);
        continue;
      }
      for (const raw of trimmed.split(SENTENCE_BOUNDARY)) {
        const text = raw.replace(/^-\s*/, "").trim();
        if (text.length > 3) current.sentences.push({ text, tokens: tokenize(text), order: order++ });
      }
    }
  }
  return sections.filter((s) => s.sentences.length);
}

/**
 * Extractive QA over the retrieved documents, in two stages:
 * 1. Pick the best *section*: IDF-weighted coverage of the question by its heading and sentences.
 * 2. Inside it, answer with the best-matching sentence, plus the section's opening sentence when the
 *    heading covers part of the question the best sentence doesn't ("Clinic timings" → "We are open…").
 * Each sentence is cited with the document it came from.
 */
export function extractiveAnswer(question: string, docs: ParsedDoc[]): string | null {
  const query = [...new Set(tokenize(question))];
  const sections = toSections(docs);
  if (!query.length || !sections.length) return null;

  const all = sections.flatMap((s) => s.sentences);
  const idf = new Map(query.map((q) => [q, Math.log(1 + all.length / (1 + all.filter((x) => matchStrength(q, x.tokens) > 0).length))]));
  const w = (q: string) => idf.get(q)!;
  const bodyScore = (s: Sentence) => query.reduce((sum, q) => sum + w(q) * matchStrength(q, s.tokens), 0);
  const covers = (tokens: string[]) => query.filter((q) => matchStrength(q, tokens) > 0);

  let best: { section: Section; score: number } | null = null;
  for (const section of sections) {
    const coverage = query.reduce(
      (sum, q) => sum + w(q) * Math.max(matchStrength(q, section.heading), ...section.sentences.map((s) => matchStrength(q, s.tokens))),
      0,
    );
    // Tie-break toward the section where a single sentence answers most of the question.
    const score = coverage + 0.25 * Math.max(...section.sentences.map(bodyScore));
    if (!best || score > best.score) best = { section, score };
  }
  if (!best || best.score < 0.5) return null;

  const { section } = best;
  const ranked = [...section.sentences].sort((a, b) => bodyScore(b) - bodyScore(a) || a.order - b.order);
  const top = ranked[0]!;
  const picked = new Set<Sentence>(bodyScore(top) > 0 ? [top] : []);
  const headingOnly = covers(section.heading).filter((q) => !covers(top.tokens).includes(q));
  if (headingOnly.length || !picked.size) picked.add(section.sentences[0]!);
  // A second body sentence from the same section, if it answers another part of the question.
  const extra = ranked.find((s) => !picked.has(s) && covers(s.tokens).some((q) => ![...picked].some((p) => covers(p.tokens).includes(q))));
  if (extra && picked.size < 2 && bodyScore(extra) >= bodyScore(top) * 0.5) picked.add(extra);

  return [...picked]
    .sort((a, b) => a.order - b.order)
    .slice(0, 2)
    .map((s) => `${/[.!?।]$/.test(s.text) ? s.text : `${s.text}.`} [${section.doc}]`)
    .join(" ");
}

/** "I'm Priya Sharma and…" → "Priya Sharma"; a second word is kept only if it is capitalised (a surname). */
export function extractName(text: string): string | undefined {
  const after = text.match(/(?:my name is|i am|i'm|this is|mera naam)\s+([\p{L}\p{M}]+)(?:\s+([\p{L}\p{M}]+))?/iu);
  if (!after?.[1]) return undefined;
  const [first, second] = [after[1], after[2]];
  const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);
  return second && /^\p{Lu}/u.test(second) ? `${cap(first)} ${second}` : cap(first);
}

function* words(text: string): Generator<ModelEvent> {
  for (const piece of text.match(/\S+\s*/g) ?? []) yield { type: "text", delta: piece };
}

function safeParse(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return { message: s };
  }
}
