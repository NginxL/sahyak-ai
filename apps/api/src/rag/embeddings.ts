import { createHash } from "node:crypto";
import OpenAI from "openai";
import type { Config } from "../config.js";

export interface Embedder {
  readonly name: string;
  readonly dim: number;
  embed(texts: string[]): Promise<number[][]>;
}

/**
 * Offline embedder using the hashing trick over word unigrams, bigrams and character trigrams.
 * No API key and no network: it lets the whole system (tests, CI, evals, local demo) run anywhere.
 * It captures lexical similarity well; switch EMBEDDING_PROVIDER=openai for true semantic embeddings.
 */
export class LocalHashEmbedder implements Embedder {
  readonly name = "local-hash";
  constructor(readonly dim: number) {}

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }

  embedOne(text: string): number[] {
    const vec = new Float64Array(this.dim);
    const words = tokenize(text);
    const add = (feature: string, weight: number) => {
      const h = createHash("md5").update(feature).digest();
      const idx = h.readUInt32LE(0) % this.dim;
      const sign = (h[4] ?? 0) & 1 ? 1 : -1;
      vec[idx] = (vec[idx] ?? 0) + sign * weight;
    };
    words.forEach((w, i) => {
      add(`w:${w}`, 1);
      const next = words[i + 1];
      if (next) add(`b:${w}_${next}`, 0.5);
      if (w.length > 3) for (let j = 0; j <= w.length - 3; j++) add(`c:${w.slice(j, j + 3)}`, 0.2);
    });
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
    return Array.from(vec, (v) => v / norm);
  }
}

const STOPWORDS = new Set(
  (
    "a an the is are was were be to of and or in on at for with by from as it its this that do does did you your we our us i me my " +
    "what when where which who how can could would should will shall have has had not no yes please there any " +
    "hai hain ka ki ke ko se me mein kya kab kaise aap hum " +
    "का की के को से में है हैं क्या कब कैसे आप हम और या तो भी पर यह वह एक कितनी कितना"
  ).split(" "),
);

/** Irregular forms and a few common synonyms, normalised to one token. */
const IRREGULAR: Record<string, string> = {
  children: "child", kids: "child", kid: "child", teeth: "tooth", dr: "doctor", doctors: "doctor",
  fee: "cost", fees: "cost", price: "cost", prices: "cost", charge: "cost", charges: "cost", costs: "cost", rate: "cost", rates: "cost",
  address: "locat", located: "locat", location: "locat", directions: "locat",
};

/** Light English stemmer (suffix stripping). Non-Latin words (e.g. Hindi) pass through unchanged. */
export function stem(word: string): string {
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (!/^[a-z]+$/.test(word) || word.length <= 4) return word;
  for (const [suffix, replacement] of [["ations", ""], ["ation", ""], ["ions", ""], ["ion", ""], ["ings", ""], ["ing", ""], ["ies", "y"], ["ed", ""], ["es", "e"], ["s", ""]] as const) {
    if (word.endsWith(suffix) && !word.endsWith("ss") && word.length - suffix.length >= 3) return word.slice(0, -suffix.length) + replacement;
  }
  return word;
}

/** Unicode-aware word split. \p{M} keeps Devanagari vowel signs (matras) attached to their letters. */
export function words(text: string): string[] {
  return (text.toLowerCase().normalize("NFC").match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => !STOPWORDS.has(w));
}

export function tokenize(text: string): string[] {
  return words(text).map(stem);
}

/** OpenAI-compatible embeddings (OpenAI, Gemini's OpenAI endpoint, Ollama, etc.). */
export class OpenAIEmbedder implements Embedder {
  readonly name: string;
  private client: OpenAI;
  constructor(
    private model: string,
    readonly dim: number,
    apiKey: string | undefined,
    baseURL?: string,
  ) {
    this.name = `openai:${model}`;
    this.client = new OpenAI({ apiKey, baseURL });
  }

  async embed(texts: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const res = await this.client.embeddings.create({
        model: this.model,
        input: texts.slice(i, i + 64),
        dimensions: this.dim,
      });
      out.push(...res.data.map((d) => d.embedding));
    }
    return out;
  }
}

export function createEmbedder(config: Config): Embedder {
  if (config.EMBEDDING_PROVIDER === "openai") {
    return new OpenAIEmbedder(config.EMBEDDING_MODEL, config.EMBEDDING_DIM, config.OPENAI_API_KEY, config.OPENAI_BASE_URL);
  }
  return new LocalHashEmbedder(config.EMBEDDING_DIM);
}

export const toPgVector = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(",")}]`;
