import type { PageProps } from "../App";
import type { Lead } from "../api";
import { fmtDate, useLoad } from "../useLoad";

function toCsv(leads: Lead[]) {
  const esc = (v: string | null) => `"${(v ?? "").replace(/"/g, '""')}"`;
  return ["name,email,phone,interest,created_at", ...leads.map((l) => [l.name, l.email, l.phone, l.interest, l.createdAt].map(esc).join(","))].join("\n");
}

export function Leads({ client }: PageProps) {
  const { data, error, reload } = useLoad(() => client.leads(), [client]);
  const leads = data?.leads ?? [];

  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(leads)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sahayak-leads.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h2>Leads</h2>
          <p className="muted">Visitors who shared a phone number or email with the assistant.</p>
        </div>
        <div className="row">
          <button className="ghost" onClick={() => void reload()}>
            Refresh
          </button>
          <button className="primary" onClick={download} disabled={!leads.length}>
            Export CSV
          </button>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="card table-card">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Contact</th>
              <th>Interested in</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id}>
                <td>
                  <b>{l.name ?? "—"}</b>
                </td>
                <td>
                  {l.phone && (
                    <div>
                      <a href={`tel:${l.phone}`}>{l.phone}</a>
                    </div>
                  )}
                  {l.email && (
                    <div>
                      <a href={`mailto:${l.email}`}>{l.email}</a>
                    </div>
                  )}
                </td>
                <td className="muted">{l.interest}</td>
                <td className="muted nowrap">{fmtDate(l.createdAt)}</td>
              </tr>
            ))}
            {data && !leads.length && (
              <tr>
                <td colSpan={4} className="muted center">
                  No leads yet. Try “Book an appointment, my number is 9876543210” in the Playground.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
