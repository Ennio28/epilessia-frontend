import { Component } from "react";
import type { ClassMetrics } from "../api";
import { pct } from "../format";

class Meter extends Component<{ label: string; value: number | null }> {
  render() {
    const { label, value } = this.props;
    return (
      <div className="meter-row">
        <div className="meter-head">
          <span>{label}</span>
          <b>{pct(value)}</b>
        </div>
        <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={1}
          aria-valuenow={value ?? undefined} aria-valuetext={pct(value)}>
          <div className="meter-fill" style={{ width: `${(value ?? 0) * 100}%` }} />
        </div>
      </div>
    );
  }
}

class AucMeter extends Component<{ value: number | null | undefined }> {
  render() {
    const v = this.props.value ?? null;
    return (
      <div className="meter-row" title="Threshold-free quality: 1 = perfect, 0.5 = chance level">
        <div className="meter-head">
          <span>AUC <small className="inline">0.5 = chance</small></span>
          <b>{v === null ? "n/a" : v.toFixed(2)}</b>
        </div>
        <div className="meter auc" role="meter" aria-label="AUC" aria-valuemin={0} aria-valuemax={1}
          aria-valuenow={v ?? undefined} aria-valuetext={v === null ? "n/a" : v.toFixed(2)}>
          <div className="meter-fill" style={{ width: `${(v ?? 0) * 100}%` }} />
          <span className="chance" />
        </div>
      </div>
    );
  }
}

class Cell extends Component<{ code: string; name: string; count: number; row: number; tint: number }> {
  render() {
    const { code, name, count, row, tint } = this.props;
    return (
      <div className="cm-cell" style={{ ["--p" as string]: tint }} title={`${name}: ${count.toLocaleString()} (${pct(row ? count / row : null)} of the row)`}>
        <b>{count.toLocaleString()}</b>
        <span>{code} · {pct(row ? count / row : null, 0)}</span>
      </div>
    );
  }
}

/** Pannello per una classe (pre-ictale = predizione, ictale = detection). */
export class MetricPanel extends Component<{ title: string; subtitle: string; m: ClassMetrics | null }> {
  render() {
    const { title, subtitle, m } = this.props;
    const c = m ?? { tp: 0, tn: 0, fp: 0, fn: 0, sensitivity: null, specificity: null };
    const pos = c.tp + c.fn, neg = c.fp + c.tn;
    return (
      <section className="metric-panel" aria-label={title}>
        <h3>{title}</h3>
        <p className="subtle">{subtitle}</p>
        <Meter label="Sensitivity" value={m ? c.sensitivity : null} />
        <Meter label="Specificity" value={m ? c.specificity : null} />
        <AucMeter value={m?.auc} />
        <div className="cm" role="table" aria-label={`${title} confusion matrix`}>
          <span />
          <span className="cm-head">Predicted +</span>
          <span className="cm-head">Predicted −</span>
          <span className="cm-side">Actual +</span>
          <Cell code="TP" name="True positives" count={c.tp} row={pos} tint={pos ? c.tp / pos : 0} />
          <Cell code="FN" name="False negatives" count={c.fn} row={pos} tint={pos ? c.fn / pos : 0} />
          <span className="cm-side">Actual −</span>
          <Cell code="FP" name="False positives" count={c.fp} row={neg} tint={neg ? c.fp / neg : 0} />
          <Cell code="TN" name="True negatives" count={c.tn} row={neg} tint={neg ? c.tn / neg : 0} />
        </div>
      </section>
    );
  }
}
