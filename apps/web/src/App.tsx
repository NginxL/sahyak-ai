import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, createSite, type Client, type Site } from "./api";
import { Conversations } from "./pages/Conversations";
import { Install } from "./pages/Install";
import { Knowledge } from "./pages/Knowledge";
import { Leads } from "./pages/Leads";
import { Overview } from "./pages/Overview";
import { Playground } from "./pages/Playground";

const KEY = "sahayak:secret";
const session = {
  get: () => {
    try {
      return sessionStorage.getItem(KEY) ?? "";
    } catch {
      return "";
    }
  },
  set: (v: string) => {
    try {
      if (v) sessionStorage.setItem(KEY, v);
      else sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};

const TABS = [
  { id: "overview", label: "Overview", icon: "📊" },
  { id: "knowledge", label: "Knowledge base", icon: "📚" },
  { id: "playground", label: "Playground", icon: "🧪" },
  { id: "leads", label: "Leads", icon: "🎯" },
  { id: "conversations", label: "Conversations", icon: "💬" },
  { id: "install", label: "Install & settings", icon: "⚙️" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export interface PageProps {
  client: Client;
  site: Site;
  meta: { embedSnippet: string; model: string; embedder: string };
  refreshSite: () => Promise<void>;
  go: (tab: Tab) => void;
}

export function App() {
  const [secret, setSecret] = useState(session.get);
  const [site, setSite] = useState<Site | null>(null);
  const [meta, setMeta] = useState<PageProps["meta"] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [newKey, setNewKey] = useState("");
  const client = useMemo(() => (secret ? createClient(secret) : null), [secret]);

  const refreshSite = useCallback(async () => {
    if (!client) return;
    try {
      const res = await client.site();
      setSite(res.site);
      setMeta({ embedSnippet: res.embedSnippet, model: res.model, embedder: res.embedder });
      session.set(secret);
    } catch (e) {
      setError((e as Error).message);
      setSecret("");
      session.set("");
    }
  }, [client, secret]);

  useEffect(() => {
    void refreshSite();
  }, [refreshSite]);

  if (!client || !site || !meta) {
    return (
      <Login
        error={error}
        onLogin={(k) => {
          setError("");
          setSecret(k.trim());
        }}
        onCreated={(k) => {
          setNewKey(k);
          setSecret(k);
        }}
      />
    );
  }

  const props: PageProps = { client, site, meta, refreshSite, go: setTab };
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          💬 <span>Sahayak AI</span>
        </div>
        <div className="site-name" title={site.name}>
          {site.name}
        </div>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
        </nav>
        <button
          className="logout"
          onClick={() => {
            session.set("");
            setSecret("");
            setSite(null);
          }}
        >
          Log out
        </button>
      </aside>
      <main>
        {newKey && (
          <div className="notice">
            <b>Save your secret key now. It won't be shown again:</b> <code>{newKey}</code>
            <button className="ghost" onClick={() => setNewKey("")}>
              Done
            </button>
          </div>
        )}
        {tab === "overview" && <Overview {...props} />}
        {tab === "knowledge" && <Knowledge {...props} />}
        {tab === "playground" && <Playground {...props} />}
        {tab === "leads" && <Leads {...props} />}
        {tab === "conversations" && <Conversations {...props} />}
        {tab === "install" && <Install {...props} />}
      </main>
    </div>
  );
}

function Login({ error, onLogin, onCreated }: { error: string; onLogin: (k: string) => void; onCreated: (k: string) => void }) {
  const [mode, setMode] = useState<"login" | "create">("login");
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");

  return (
    <div className="login">
      <div className="card login-card">
        <h1>💬 Sahayak AI</h1>
        <p className="muted">An AI assistant for your website that answers in Hindi and English, captures leads, and hands off to WhatsApp.</p>
        <div className="segmented">
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
            I have a key
          </button>
          <button className={mode === "create" ? "active" : ""} onClick={() => setMode("create")}>
            Create a site
          </button>
        </div>
        {mode === "login" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onLogin(key);
            }}
          >
            <label>
              Secret key
              <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk_…" autoFocus />
            </label>
            <button className="primary" disabled={!key.startsWith("sk_")}>
              Open dashboard
            </button>
            <p className="hint">
              Running locally? <code>npm run seed</code> prints a demo key.
            </p>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setLocalError("");
              try {
                const res = await createSite({ name, whatsappNumber: whatsapp.replace(/\D/g, "") || null });
                onCreated(res.secretKey);
              } catch (err) {
                setLocalError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Business name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sharma Sweets" autoFocus />
            </label>
            <label>
              WhatsApp number (optional)
              <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="919876543210" />
            </label>
            <button className="primary" disabled={busy || name.trim().length < 2}>
              {busy ? "Creating…" : "Create site"}
            </button>
          </form>
        )}
        {(error || localError) && <p className="error">{localError || error}</p>}
        <p className="hint center-text">
          Just looking? <a href="/demo">Try the live demo clinic website →</a>
        </p>
      </div>
    </div>
  );
}
