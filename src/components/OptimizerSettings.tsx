import { Component } from "react";
import { api, type Network, type Optimizer, type RecommendedOptimizer } from "../api";
import { NETWORK_LABEL } from "../format";
import { isCustom, parseOptional, withField } from "../optimizer";

interface Props {
  optimizer: Optimizer;
  onChange: (o: Optimizer) => void;
  networks: Network[];
}

interface State {
  /** Valori consigliati dal backend per ogni rete (null finche' non arrivano o se non li espone). */
  defaults: Record<string, RecommendedOptimizer> | null;
}

const SCHEDULE_LABEL = { none: "constant", cosine: "cosine decay" } as const;

/**
 * Regolazione dell'ottimizzazione (weight decay, learning rate, early stopping, rumore, seed).
 * Un campo vuoto significa "valore consigliato per la rete", scelto dal backend: la maggior parte degli
 * utenti non deve toccare nulla.
 */
export class OptimizerSettings extends Component<Props, State> {
  state: State = { defaults: null };

  componentDidMount() {
    api.trainDefaults().then((defaults) => this.setState({ defaults })).catch(() => this.setState({ defaults: null }));
  }

  private num = (key: "weight_decay" | "patience" | "noise" | "seed", text: string) =>
    this.props.onChange(withField(this.props.optimizer, key, parseOptional(text)));

  /** Valore consigliato mostrato come segnaposto: uguale per tutte le reti, altrimenti "auto". */
  private placeholder(key: keyof Optimizer): string {
    const { defaults } = this.state;
    if (key === "seed") return "random";
    if (!defaults) return "auto";
    const values = new Set(this.props.networks.map((n) => defaults[n]?.[key]).filter((v) => v !== undefined));
    return values.size === 1 ? String([...values][0]) : "auto";
  }

  private recommended() {
    const { defaults } = this.state;
    if (!defaults) return null;
    return this.props.networks.filter((n) => defaults[n]).map((n) => {
      const d = defaults[n];
      return (
        <li key={n}>
          <b>{NETWORK_LABEL[n]}</b>: weight decay {d.weight_decay}, {SCHEDULE_LABEL[d.schedule]} learning rate,{" "}
          {d.patience ? `stop after ${d.patience} epochs without improvement` : "no early stopping"}, input noise {d.noise}
        </li>
      );
    });
  }

  render() {
    const { optimizer, onChange } = this.props;
    const rec = this.recommended();
    return (
      <details className="advanced">
        <summary>
          Advanced: optimizer and overfitting
          {isCustom(optimizer) ? <span className="badge">custom</span> : <span className="badge">recommended</span>}
        </summary>
        <p className="subtle">
          Networks tend to memorise the few training seizures. These settings fight that. Leave a field empty to use the
          value recommended for each network.
        </p>
        <div className="settings-grid">
          <label className="field">
            <span>Early stopping<small className="inline">epochs without improvement</small></span>
            <input type="number" min={0} max={200} step={1} placeholder={this.placeholder("patience")}
              value={optimizer.patience ?? ""} onChange={(e) => this.num("patience", e.target.value)} />
          </label>
          <label className="field">
            <span>Weight decay<small className="inline">0 – 1</small></span>
            <input type="number" min={0} max={1} step={0.005} placeholder={this.placeholder("weight_decay")}
              value={optimizer.weight_decay ?? ""} onChange={(e) => this.num("weight_decay", e.target.value)} />
          </label>
          <label className="field">
            <span>Input noise<small className="inline">std. deviations</small></span>
            <input type="number" min={0} max={2} step={0.05} placeholder={this.placeholder("noise")}
              value={optimizer.noise ?? ""} onChange={(e) => this.num("noise", e.target.value)} />
          </label>
          <label className="field">
            <span>Learning rate</span>
            <select value={optimizer.schedule ?? ""}
              onChange={(e) => onChange(withField(optimizer, "schedule", (e.target.value || undefined) as Optimizer["schedule"]))}>
              <option value="">Recommended</option>
              <option value="cosine">Cosine decay</option>
              <option value="none">Constant</option>
            </select>
          </label>
          <label className="field">
            <span>Seed<small className="inline">same seed, same result</small></span>
            <input type="number" min={0} step={1} placeholder="random"
              value={optimizer.seed ?? ""} onChange={(e) => this.num("seed", e.target.value)} />
          </label>
        </div>
        <p className="advanced-actions">
          <button className="secondary" disabled={!isCustom(optimizer)} onClick={() => onChange({})}>Reset to recommended</button>
        </p>
        {rec && rec.length > 0 && (
          <>
            <small className="subtle">Recommended values</small>
            <ul className="recommended">{rec}</ul>
          </>
        )}
      </details>
    );
  }
}
