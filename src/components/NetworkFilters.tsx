import { Component, type ChangeEvent } from "react";
import type { DatasetInfo, Network } from "../api";
import { NETWORK_LABEL } from "../format";
import { ALL_NETWORKS, filtersActive, type NetworksFilters } from "../networks";

interface Props {
  filters: NetworksFilters;
  datasets: DatasetInfo[];
  /** Dataset selezionato nell'app: e' quello che significa "Current". */
  currentDataset: string;
  onChange: (f: NetworksFilters) => void;
}

/** Filtri della pagina Networks: dataset, reti, date, AUC minima e due interruttori. */
export default class NetworkFilters extends Component<Props> {
  private patch(p: Partial<NetworksFilters>) {
    this.props.onChange({ ...this.props.filters, ...p });
  }

  private onScope = (e: ChangeEvent<HTMLSelectElement>) => {
    const v = e.target.value;
    if (v === "current" || v === "all") this.patch({ scope: v, datasetId: "" });
    else this.patch({ scope: "id", datasetId: v.slice(3) });
  };

  private toggleNetwork(n: Network, on: boolean) {
    const { networks } = this.props.filters;
    this.patch({ networks: ALL_NETWORKS.filter((x) => (x === n ? on : networks.includes(x))) });
  }

  private auc(v: string): number | null {
    if (v.trim() === "") return null;
    const x = Number(v);
    return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null;
  }

  render() {
    const { filters: f, datasets, currentDataset } = this.props;
    const scopeValue = f.scope === "id" ? `id:${f.datasetId}` : f.scope;
    const known = datasets.some((d) => d.id === f.datasetId);

    return (
      <div className="filters net-filters">
        <label>Dataset
          <select value={scopeValue} onChange={this.onScope}>
            <option value="current">Current ({currentDataset})</option>
            <option value="all">All datasets</option>
            {f.scope === "id" && !known && <option value={`id:${f.datasetId}`}>{f.datasetId}</option>}
            {datasets.map((d) => <option key={d.id} value={`id:${d.id}`}>{d.name}</option>)}
          </select>
        </label>

        <fieldset className="nf-networks">
          <legend>Networks</legend>
          <span className="nf-row">
            {ALL_NETWORKS.map((n) => (
              <label key={n} className="check">
                <input type="checkbox" checked={f.networks.includes(n)} onChange={(e) => this.toggleNetwork(n, e.target.checked)} />
                {NETWORK_LABEL[n]}
              </label>
            ))}
          </span>
        </fieldset>

        <label>Trained from
          <input type="date" value={f.from} max={f.to || undefined} onChange={(e) => this.patch({ from: e.target.value })} />
        </label>
        <label>to
          <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => this.patch({ to: e.target.value })} />
        </label>

        <label>Min pre-ictal AUC
          <input type="number" min={0} max={1} step={0.05} value={f.minPreAuc ?? ""}
            onChange={(e) => this.patch({ minPreAuc: this.auc(e.target.value) })} />
        </label>
        <label>Min ictal AUC
          <input type="number" min={0} max={1} step={0.05} value={f.minIctAuc ?? ""}
            onChange={(e) => this.patch({ minIctAuc: this.auc(e.target.value) })} />
        </label>

        <label className="check">
          <input type="checkbox" checked={f.hideLegacy} onChange={(e) => this.patch({ hideLegacy: e.target.checked })} /> Hide legacy
        </label>
        <label className="check">
          <input type="checkbox" checked={f.hideNoResults} onChange={(e) => this.patch({ hideNoResults: e.target.checked })} /> Hide without results
        </label>

        {filtersActive(f) && (
          <button className="ghost" onClick={() => this.props.onChange({ ...f, scope: "current", datasetId: "", networks: [...ALL_NETWORKS], from: "", to: "", minPreAuc: null, minIctAuc: null, hideLegacy: false, hideNoResults: false })}>
            Reset filters
          </button>
        )}
      </div>
    );
  }
}
