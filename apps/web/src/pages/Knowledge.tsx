import { useState } from "react";
import type { PageProps } from "../App";
import { fmtDate, useLoad } from "../useLoad";

export function Knowledge({ client }: PageProps) {
  const { data, error, reload } = useLoad(() => client.documents(), [client]);
  const [mode, setMode] = useState<"url" | "text">("url");
  const [url, setUrl] = useState("");
  const [crawl, setCrawl] = useState(true);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "url") {
        const res = await client.addUrl(url, crawl);
        const added = res.results.filter((r) => !r.skipped);
        setMessage({ ok: true, text: `Imported ${added.length} page(s), ${added.reduce((n, r) => n + r.chunks, 0)} chunks. ${res.results.length - added.length} unchanged.` });
        setUrl("");
      } else {
        await client.addText(title, content);
        setMessage({ ok: true, text: `Added "${title}".` });
        setTitle("");
        setContent("");
      }
      await reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Knowledge base</h2>
          <p className="muted">Everything the assistant is allowed to answer from. Content is chunked, embedded and indexed for hybrid search.</p>
        </div>
      </header>

      <form className="card form" onSubmit={submit}>
        <div className="segmented">
          <button type="button" className={mode === "url" ? "active" : ""} onClick={() => setMode("url")}>
            Import website
          </button>
          <button type="button" className={mode === "text" ? "active" : ""} onClick={() => setMode("text")}>
            Paste text / FAQ
          </button>
        </div>
        {mode === "url" ? (
          <>
            <label>
              Page URL
              <input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourbusiness.in" />
            </label>
            <label className="check">
              <input type="checkbox" checked={crawl} onChange={(e) => setCrawl(e.target.checked)} /> Also crawl linked pages on the same site (up to 15)
            </label>
          </>
        ) : (
          <>
            <label>
              Title
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pricing & FAQ" />
            </label>
            <label>
              Content (Markdown supported; headings help retrieval)
              <textarea required rows={8} value={content} onChange={(e) => setContent(e.target.value)} placeholder={"## Timings\nWe are open 10am–8pm…"} />
            </label>
          </>
        )}
        <div className="row">
          <button className="primary" disabled={busy}>
            {busy ? "Indexing…" : mode === "url" ? "Import" : "Add"}
          </button>
          {message && <span className={message.ok ? "success" : "error"}>{message.text}</span>}
        </div>
      </form>

      {error && <p className="error">{error}</p>}
      <div className="card table-card">
        <table>
          <thead>
            <tr>
              <th>Document</th>
              <th>Chunks</th>
              <th>Added</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.documents.map((d) => (
              <tr key={d.id}>
                <td>
                  <b>{d.title}</b>
                  {d.url && (
                    <div>
                      <a href={d.url} target="_blank" rel="noreferrer" className="muted small">
                        {d.url}
                      </a>
                    </div>
                  )}
                </td>
                <td>{d.chunks}</td>
                <td className="muted">{fmtDate(d.createdAt)}</td>
                <td>
                  <button
                    className="ghost danger"
                    onClick={async () => {
                      if (confirm(`Remove "${d.title}" from the knowledge base?`)) {
                        await client.deleteDoc(d.id);
                        await reload();
                      }
                    }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
            {data && !data.documents.length && (
              <tr>
                <td colSpan={4} className="muted center">
                  No documents yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
