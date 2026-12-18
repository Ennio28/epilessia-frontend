import type { ReactNode } from "react";
import { pct } from "../format";
import { routeHref, type Page } from "../router";

export function Card({ title, hint, actions, children, className = "" }: {
  title: string; hint?: string; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      <header className="card-head">
        <div>
          <h2>{title}</h2>
          {hint && <p className="subtle">{hint}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function PageHead({ title, lead, actions }: { title: string; lead: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p className="subtle">{lead}</p>
      </div>
      {actions}
    </div>
  );
}

/** Link con l'aspetto di un pulsante (la navigazione resta un vero <a>, apribile in un'altra scheda). */
export function LinkButton({ page, runId, children, secondary = false }: {
  page: Page; runId?: number | null; children: ReactNode; secondary?: boolean;
}) {
  return <a className={`btn ${secondary ? "secondary" : ""}`} href={routeHref(page, runId)}>{children}</a>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}

export function ClassBar({ counts }: { counts: Record<string, number> }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const parts = [
    { key: "interictal", name: "Interictal", color: "var(--neutral)" },
    { key: "preictal", name: "Pre-ictal", color: "var(--s1)" },
    { key: "ictal", name: "Ictal", color: "var(--s2)" },
  ];
  return (
    <div>
      <div className="segbar" role="img"
        aria-label={parts.map((p) => `${p.name} ${pct(counts[p.key] / total)}`).join(", ")}>
        {parts.map((p) => (
          <span key={p.key} title={`${p.name}: ${counts[p.key].toLocaleString()} (${pct(counts[p.key] / total)})`}
            style={{ flexGrow: Math.max(counts[p.key], total * 0.004), background: p.color }} />
        ))}
      </div>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.key}><span className="key-box" style={{ background: p.color }} />{p.name} {pct(counts[p.key] / total)}</li>
        ))}
      </ul>
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

export function Toggle({ checked, onChange, title, hint }: {
  checked: boolean; onChange: (v: boolean) => void; title: string; hint: string;
}) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><b>{title}</b><small>{hint}</small></span>
    </label>
  );
}
