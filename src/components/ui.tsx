import { Component, type ReactNode } from "react";
import { pct } from "../format";
import { routeHref, type Page } from "../router";

interface CardProps { title: string; hint?: string; actions?: ReactNode; children: ReactNode; className?: string }

export class Card extends Component<CardProps> {
  render() {
    const { title, hint, actions, children, className = "" } = this.props;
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
}

export class PageHead extends Component<{ title: string; lead: string; actions?: ReactNode }> {
  render() {
    const { title, lead, actions } = this.props;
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
}

/** Link con l'aspetto di un pulsante (la navigazione resta un vero <a>, apribile in un'altra scheda). */
export class LinkButton extends Component<{
  page: Page; runId?: number | null; children: ReactNode; secondary?: boolean;
}> {
  render() {
    const { page, runId, children, secondary = false } = this.props;
    return <a className={`btn ${secondary ? "secondary" : ""}`} href={routeHref(page, runId)}>{children}</a>;
  }
}

export class EmptyState extends Component<{ title: string; children?: ReactNode }> {
  render() {
    const { title, children } = this.props;
    return (
      <div className="empty">
        <b>{title}</b>
        {children && <div className="empty-actions">{children}</div>}
      </div>
    );
  }
}

const CLASS_PARTS = [
  { key: "interictal", name: "Interictal", color: "var(--neutral)" },
  { key: "preictal", name: "Pre-ictal", color: "var(--s1)" },
  { key: "ictal", name: "Ictal", color: "var(--s2)" },
] as const;

export class ClassBar extends Component<{ counts: Record<string, number> }> {
  render() {
    const { counts } = this.props;
    const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
    return (
      <div>
        <div className="segbar" role="img"
          aria-label={CLASS_PARTS.map((p) => `${p.name} ${pct(counts[p.key] / total)}`).join(", ")}>
          {CLASS_PARTS.map((p) => (
            <span key={p.key} title={`${p.name}: ${counts[p.key].toLocaleString()} (${pct(counts[p.key] / total)})`}
              style={{ flexGrow: Math.max(counts[p.key], total * 0.004), background: p.color }} />
          ))}
        </div>
        <ul className="legend">
          {CLASS_PARTS.map((p) => (
            <li key={p.key}><span className="key-box" style={{ background: p.color }} />{p.name} {pct(counts[p.key] / total)}</li>
          ))}
        </ul>
      </div>
    );
  }
}

export class Stat extends Component<{ label: string; value: ReactNode }> {
  render() {
    const { label, value } = this.props;
    return (
      <div className="stat">
        <span className="stat-value">{value}</span>
        <span className="stat-label">{label}</span>
      </div>
    );
  }
}

export class Toggle extends Component<{
  checked: boolean; onChange: (v: boolean) => void; title: string; hint: string;
}> {
  render() {
    const { checked, onChange, title, hint } = this.props;
    return (
      <label className="toggle">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span><b>{title}</b><small>{hint}</small></span>
      </label>
    );
  }
}
