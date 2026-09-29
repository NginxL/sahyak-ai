import { useRef, useState } from "react";
import type { PageProps } from "../App";
import { streamChat, type Source } from "../api";

interface Turn {
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  tools?: { name: string; ok: boolean; data?: Record<string, unknown> }[];
  latencyMs?: number;
  error?: boolean;
}

const EXAMPLES = ["How much is a root canal for a molar?", "Are you open on Sunday?", "रूट कैनाल की कीमत कितनी है?", "Book braces consultation, I'm Priya, 9876543210", "Can I talk to someone on WhatsApp?"];

/** Render "[2]" markers as citation badges. */
function withCitations(text: string) {
  return text.split(/(\[\d+\])/g).map((part, i) =>
    /^\[\d+\]$/.test(part) ? (
      <sup key={i} className="cite">
        {part.slice(1, -1)}
      </sup>
    ) : (
      part
    ),
  );
}

export function Playground({ site }: PageProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const conversation = useRef<string | undefined>(undefined);
  const logRef = useRef<HTMLDivElement>(null);

  const update = (fn: (t: Turn) => Turn) =>
    setTurns((all) => {
      const copy = [...all];
      copy[copy.length - 1] = fn(copy[copy.length - 1]!);
      return copy;
    });

  const ask = async (message: string) => {
    if (!message.trim() || busy) return;
    setBusy(true);
    setInput("");
    setTurns((t) => [...t, { role: "user", text: message }, { role: "assistant", text: "", tools: [] }]);
    try {
      await streamChat(site.publicKey, message, conversation.current, {
        conversation: (id) => (conversation.current = id),
        sources: (sources) => update((t) => ({ ...t, sources })),
        text: (delta) => {
          update((t) => ({ ...t, text: t.text + delta }));
          logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
        },
        tool: (tool) => update((t) => ({ ...t, tools: [...(t.tools ?? []), tool] })),
        done: (d) => update((t) => ({ ...t, latencyMs: d.latencyMs })),
      });
    } catch (err) {
      update((t) => ({ ...t, text: (err as Error).message, error: true }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Playground</h2>
          <p className="muted">Test the assistant exactly as visitors see it, with the retrieved sources and tool calls shown.</p>
        </div>
        <button
          className="ghost"
          onClick={() => {
            setTurns([]);
            conversation.current = undefined;
          }}
        >
          New conversation
        </button>
      </header>
      <div className="card playground">
        <div className="log" ref={logRef}>
          {!turns.length && (
            <div className="examples">
              {EXAMPLES.map((e) => (
                <button key={e} className="chip" onClick={() => ask(e)}>
                  {e}
                </button>
              ))}
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`turn ${t.role}`}>
              <div className={`bubble${t.error ? " error-bubble" : ""}`}>{t.text ? withCitations(t.text) : busy && i === turns.length - 1 ? "…" : ""}</div>
              {t.role === "assistant" && (t.tools?.length || t.sources?.length || t.latencyMs) ? (
                <div className="trace">
                  {t.tools?.map((tool, j) => (
                    <span key={j} className={`pill ${tool.ok ? "ok" : "bad"}`}>
                      🔧 {tool.name}
                      {typeof tool.data?.link === "string" && (
                        <>
                          {" · "}
                          <a href={tool.data.link} target="_blank" rel="noreferrer">
                            WhatsApp link
                          </a>
                        </>
                      )}
                    </span>
                  ))}
                  {t.latencyMs !== undefined && <span className="pill">⏱ {(t.latencyMs / 1000).toFixed(2)}s</span>}
                  {t.sources?.length ? (
                    <details>
                      <summary>{t.sources.length} sources retrieved</summary>
                      <ol>
                        {t.sources.map((s) => (
                          <li key={s.index}>
                            <b>[{s.index}] {s.title}</b> <span className="muted">{s.snippet}…</span>
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask something a visitor might ask…" />
          <button className="primary" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
      </div>
    </>
  );
}
