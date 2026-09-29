import type { PageProps } from "../App";
import { useLoad } from "../useLoad";

export function Overview({ client, site, meta, go }: PageProps) {
  const { data: stats, error } = useLoad(() => client.stats(), [client]);

  const cards = stats
    ? [
        { label: "Conversations", value: stats.conversations, hint: "Total chats started" },
        { label: "Leads captured", value: stats.leads, hint: "Phone or email shared", accent: true },
        { label: "Knowledge", value: `${stats.documents} docs`, hint: `${stats.chunks} searchable chunks` },
        { label: "Avg response", value: `${(stats.avgLatencyMs / 1000).toFixed(2)}s`, hint: "Retrieval + generation" },
        { label: "Unanswered", value: stats.unanswered, hint: "Questions to add content for" },
      ]
    : [];

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Overview</h2>
          <p className="muted">How {site.name}'s assistant is doing.</p>
        </div>
        <a className="button" href={`/demo?key=${site.publicKey}`} target="_blank" rel="noreferrer">
          Open demo site ↗
        </a>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="stats">
        {cards.map((c) => (
          <div key={c.label} className={`card stat${c.accent ? " accent" : ""}`}>
            <span className="muted">{c.label}</span>
            <strong>{c.value}</strong>
            <small className="muted">{c.hint}</small>
          </div>
        ))}
      </div>
      {stats && stats.documents === 0 && (
        <div className="card empty">
          <h3>Add your first content</h3>
          <p className="muted">The assistant only answers from your own content. Import your website or paste your FAQ to get started.</p>
          <button className="primary" onClick={() => go("knowledge")}>
            Add knowledge
          </button>
        </div>
      )}
      <div className="card">
        <h3>Setup</h3>
        <dl className="kv">
          <dt>Model</dt>
          <dd>
            <code>{meta.model}</code>
            {meta.model.startsWith("mock") && <span className="pill">Offline demo mode: set ANTHROPIC_API_KEY or OPENAI_API_KEY for a real LLM</span>}
          </dd>
          <dt>Embeddings</dt>
          <dd>
            <code>{meta.embedder}</code>
          </dd>
          <dt>WhatsApp handoff</dt>
          <dd>{site.whatsappNumber ? `+${site.whatsappNumber}` : <span className="muted">Not set up</span>}</dd>
          <dt>Allowed origins</dt>
          <dd>{site.allowedOrigins.length ? site.allowedOrigins.join(", ") : <span className="muted">Any (set this before going live)</span>}</dd>
        </dl>
      </div>
    </>
  );
}
