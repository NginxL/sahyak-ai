export interface Site {
  id: string;
  name: string;
  description: string;
  publicKey: string;
  allowedOrigins: string[];
  whatsappNumber: string | null;
  createdAt: string;
}

export interface Doc {
  id: string;
  title: string;
  url: string | null;
  chunks: number;
  createdAt: string;
}

export interface Lead {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  interest: string | null;
  createdAt: string;
}

export interface Stats {
  conversations: number;
  leads: number;
  documents: number;
  chunks: number;
  avgLatencyMs: number;
  unanswered: number;
}

export interface Conversation {
  id: string;
  createdAt: string;
  messages: number;
  firstMessage: string | null;
}

export interface Source {
  index: number;
  title: string;
  url: string | null;
  snippet: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createClient(secretKey: string) {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(path, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${secretKey}`, ...init.headers },
    });
    if (res.status === 204) return undefined as T;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body.details?.[0]?.message ?? body.error ?? `HTTP ${res.status}`);
    return body as T;
  }
  return {
    site: () => call<{ site: Site; embedSnippet: string; model: string; embedder: string }>("/v1/site"),
    updateSite: (patch: Partial<Site>) => call<{ site: Site }>("/v1/site", { method: "PATCH", body: JSON.stringify(patch) }),
    stats: () => call<Stats>("/v1/stats"),
    documents: () => call<{ documents: Doc[] }>("/v1/knowledge"),
    addText: (title: string, content: string) => call("/v1/knowledge/text", { method: "POST", body: JSON.stringify({ title, content }) }),
    addUrl: (url: string, crawl: boolean) =>
      call<{ results: { title: string; chunks: number; skipped: boolean }[] }>("/v1/knowledge/url", { method: "POST", body: JSON.stringify({ url, crawl }) }),
    deleteDoc: (id: string) => call(`/v1/knowledge/${id}`, { method: "DELETE" }),
    leads: () => call<{ leads: Lead[] }>("/v1/leads"),
    conversations: () => call<{ conversations: Conversation[] }>("/v1/conversations"),
    conversation: (id: string) => call<{ messages: { role: string; content: string; createdAt: string }[] }>(`/v1/conversations/${id}`),
  };
}

export type Client = ReturnType<typeof createClient>;

export async function createSite(input: { name: string; description?: string; whatsappNumber?: string | null }) {
  const res = await fetch("/v1/sites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  const body = await res.json();
  if (!res.ok) throw new ApiError(res.status, body.details?.[0]?.message ?? body.error);
  return body as { site: Site; secretKey: string; embedSnippet: string };
}

/** Stream a chat turn through the same public endpoint the widget uses. */
export async function streamChat(
  publicKey: string,
  message: string,
  conversationId: string | undefined,
  on: {
    conversation?: (id: string) => void;
    sources?: (s: Source[]) => void;
    text?: (delta: string) => void;
    tool?: (t: { name: string; ok: boolean; data?: Record<string, unknown> }) => void;
    done?: (d: { latencyMs: number; model: string; steps: number }) => void;
  },
) {
  const res = await fetch("/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-site-key": publicKey },
    body: JSON.stringify({ message, conversationId }),
  });
  if (!res.ok || !res.body) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? "Chat failed");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const raw of events) {
      const event = raw.match(/^event: (.+)$/m)?.[1];
      const data = JSON.parse(raw.match(/^data: (.+)$/m)?.[1] ?? "null");
      if (event === "conversation") on.conversation?.(data.conversationId);
      else if (event === "sources") on.sources?.(data.sources);
      else if (event === "text") on.text?.(data.delta);
      else if (event === "tool") on.tool?.(data);
      else if (event === "done") on.done?.(data);
      else if (event === "error") throw new Error(data.error);
    }
  }
}
