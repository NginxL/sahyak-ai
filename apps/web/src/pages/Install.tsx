import { useState } from "react";
import type { PageProps } from "../App";

export function Install({ client, site, meta, refreshSite }: PageProps) {
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(site.name);
  const [description, setDescription] = useState(site.description);
  const [whatsapp, setWhatsapp] = useState(site.whatsappNumber ?? "");
  const [origins, setOrigins] = useState(site.allowedOrigins.join("\n"));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      await client.updateSite({
        name,
        description,
        whatsappNumber: whatsapp.replace(/\D/g, "") || null,
        allowedOrigins: origins
          .split(/\s+/)
          .map((o) => o.trim().replace(/\/$/, ""))
          .filter(Boolean),
      });
      await refreshSite();
      setStatus({ ok: true, text: "Saved" });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Install & settings</h2>
          <p className="muted">Add one line to any website: WordPress, Shopify, Wix, Webflow or plain HTML.</p>
        </div>
      </header>
      <div className="card">
        <h3>Embed code</h3>
        <p className="muted">Paste this just before the closing &lt;/body&gt; tag.</p>
        <pre className="code">{meta.embedSnippet}</pre>
        <button
          className="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(meta.embedSnippet);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied ✓" : "Copy snippet"}
        </button>
        <p className="hint">
          Optional attributes: <code>data-color="#0f766e"</code> <code>data-title="Ask us"</code> <code>data-greeting="…"</code> <code>data-position="left"</code>{" "}
          <code>data-suggestions="Timings|Prices"</code>
        </p>
      </div>

      <form className="card form" onSubmit={save}>
        <h3>Settings</h3>
        <label>
          Business name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Short description (helps the assistant introduce the business)
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          WhatsApp number for human handoff (with country code)
          <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="919876543210" />
        </label>
        <label>
          Allowed website origins, one per line (blocks your key from being used on other sites)
          <textarea rows={3} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://yourbusiness.in" />
        </label>
        <div className="row">
          <button className="primary">Save settings</button>
          {status && <span className={status.ok ? "success" : "error"}>{status.text}</span>}
        </div>
      </form>

      <div className="card">
        <h3>Keys</h3>
        <dl className="kv">
          <dt>Public key</dt>
          <dd>
            <code>{site.publicKey}</code> <span className="muted">safe to embed in HTML</span>
          </dd>
          <dt>Secret key</dt>
          <dd className="muted">Shown once when the site was created. Never put it in frontend code.</dd>
        </dl>
      </div>
    </>
  );
}
