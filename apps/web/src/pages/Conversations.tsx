import { useState } from "react";
import type { PageProps } from "../App";
import { fmtDate, useLoad } from "../useLoad";

export function Conversations({ client }: PageProps) {
  const { data, error } = useLoad(() => client.conversations(), [client]);
  const [selected, setSelected] = useState<string | null>(null);
  const transcript = useLoad(async () => (selected ? client.conversation(selected) : null), [client, selected]);

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Conversations</h2>
          <p className="muted">Read what visitors are asking, and find gaps in your content.</p>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="split">
        <div className="card list">
          {data?.conversations.map((c) => (
            <button key={c.id} className={`list-item${selected === c.id ? " active" : ""}`} onClick={() => setSelected(c.id)}>
              <span className="ellipsis">{c.firstMessage ?? "(empty)"}</span>
              <small className="muted">
                {fmtDate(c.createdAt)} · {c.messages} messages
              </small>
            </button>
          ))}
          {data && !data.conversations.length && <p className="muted center">No conversations yet.</p>}
        </div>
        <div className="card transcript">
          {!selected && <p className="muted center">Select a conversation</p>}
          {transcript.data?.messages.map((m, i) => (
            <div key={i} className={`turn ${m.role}`}>
              <div className="bubble">{m.content}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
