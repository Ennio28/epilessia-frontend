import { Component, type ReactNode } from "react";
import type { SavedNetwork } from "../api";
import { NETWORK_LABEL, auc, deltaTone, duration, perHour, signedDelta, type DeltaTone } from "../format";
import { diffSettings, incomparableReasons, resultOf } from "../networks";
import { when } from "../state";
import NetworkDiagram from "./NetworkDiagram";
import { Card } from "./ui";

const TONE_WORD: Record<DeltaTone, string> = { better: "better", worse: "worse", same: "unchanged", none: "" };

/** Differenza con segno, freccia e parola nascosta: il significato non dipende solo dal colore. */
export class DeltaValue extends Component<{ value: number | null | undefined; digits?: number; lowerIsBetter?: boolean }> {
  render() {
    const { value, digits = 2, lowerIsBetter = false } = this.props;
    const tone = deltaTone(value, lowerIsBetter, 0.5 * 10 ** -digits);
    if (tone === "none") return <span className="delta none">–</span>;
    const arrow = tone === "same" ? "•" : (value as number) > 0 ? "▲" : "▼";
    return (
      <span className={`delta ${tone}`}>
        <span aria-hidden>{arrow}</span> {signedDelta(value, digits)}
        <span className="sr"> ({TONE_WORD[tone]})</span>
      </span>
    );
  }
}

/** Nome di una rete nel confronto: tipo, dataset, data ed eventuale etichetta. */
export function networkTitle(n: SavedNetwork): string {
  return `${NETWORK_LABEL[n.network]} · ${n.dataset} · ${when(n.meta.trained_at)}${n.label ? ` · ${n.label}` : ""}`;
}

interface Props { a: SavedNetwork; b: SavedNetwork; onClose: () => void }

/** Due reti affiancate: impostazioni (con le differenze evidenziate), metriche, differenze e schemi. */
export default class VersionCompare extends Component<Props> {
  render() {
    const { a, b, onClose } = this.props;
    const ra = resultOf(a), rb = resultOf(b);
    const ea = ra?.events, eb = rb?.events;
    const reasons = incomparableReasons(a, b);
    const settings = diffSettings(a, b);
    const diffCount = settings.filter((r) => r.differs).length;

    const ratio = (x: { predicted?: number; detected?: number; seizures: number } | undefined, key: "predicted" | "detected") =>
      x ? `${x[key] ?? 0}/${x.seizures}` : "–";
    const metric = (label: string, va: string, vb: string, delta: ReactNode) => (
      <tr key={label}><th scope="row">{label}</th><td className="num">{va}</td><td className="num">{vb}</td><td className="num">{delta}</td></tr>
    );
    const dv = (x: number | null | undefined, y: number | null | undefined) =>
      x === null || x === undefined || y === null || y === undefined ? null : y - x;

    return (
      <Card title="Compare" hint={`${diffCount} setting${diffCount === 1 ? "" : "s"} differ`} className="nd-compare"
        actions={<button className="secondary" onClick={onClose}>Close comparison</button>}>
        {reasons.length > 0 && (
          <p className="insights" role="note">Not directly comparable: {reasons.join("; ")}. Differences in the results may come from this.</p>
        )}

        <div className="table-wrap">
          <table>
            <caption className="sr">Settings of the two networks</caption>
            <thead><tr><th>Setting</th><th>A: {networkTitle(a)}</th><th>B: {networkTitle(b)}</th></tr></thead>
            <tbody>
              {settings.map((r) => (
                <tr key={r.label} className={r.differs ? "nd-diff" : ""}>
                  <th scope="row">{r.label}{r.differs && <span className="sr"> (differs)</span>}</th>
                  <td>{r.a}{r.differs && <span aria-hidden className="diff-mark"> ≠</span>}</td>
                  <td>{r.b}{r.differs && <span aria-hidden className="diff-mark"> ≠</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3>Results on the test set</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Metric</th><th className="num">A</th><th className="num">B</th><th className="num">B − A</th></tr></thead>
            <tbody>
              {metric("Pre-ictal AUC", auc(ra?.preictal.auc), auc(rb?.preictal.auc), <DeltaValue value={dv(ra?.preictal.auc, rb?.preictal.auc)} />)}
              {metric("Seizures predicted", ratio(ea?.preictal, "predicted"), ratio(eb?.preictal, "predicted"), null)}
              {metric("Pre-ictal false alarms/h", perHour(ea?.preictal.fa_per_hour), perHour(eb?.preictal.fa_per_hour),
                <DeltaValue value={dv(ea?.preictal.fa_per_hour, eb?.preictal.fa_per_hour)} digits={1} lowerIsBetter />)}
              {metric("Ictal AUC", auc(ra?.ictal.auc), auc(rb?.ictal.auc), <DeltaValue value={dv(ra?.ictal.auc, rb?.ictal.auc)} />)}
              {metric("Seizures detected", ratio(ea?.ictal, "detected"), ratio(eb?.ictal, "detected"), null)}
              {metric("Ictal false alarms/h", perHour(ea?.ictal.fa_per_hour), perHour(eb?.ictal.fa_per_hour),
                <DeltaValue value={dv(ea?.ictal.fa_per_hour, eb?.ictal.fa_per_hour)} digits={1} lowerIsBetter />)}
              {metric("Training time", duration(a.train_run?.duration_s), duration(b.train_run?.duration_s), null)}
            </tbody>
          </table>
        </div>

        <div className="grid-2 nd-pair">
          <div><h3>A · {NETWORK_LABEL[a.network]}</h3><NetworkDiagram n={a} compact /></div>
          <div><h3>B · {NETWORK_LABEL[b.network]}</h3><NetworkDiagram n={b} compact /></div>
        </div>
      </Card>
    );
  }
}
