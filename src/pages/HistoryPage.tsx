import { api, type Network, type RunSummary } from "../api";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, duration, pct } from "../format";
import { routeHref } from "../router";
import { AppComponent, when } from "../state";

interface HistoryState {
  allDatasets: boolean;
  everything: RunSummary[];
  action: "all" | "train" | "test";
  network: Network | "all";
}

export default class HistoryPage extends AppComponent<object, HistoryState> {
  state: HistoryState = { allDatasets: false, everything: [], action: "all", network: "all" };
  // ultimo elenco del provider visto: serve a capire quando ricaricare "tutti i dataset"
  private seenScoped: RunSummary[] | undefined;

  componentDidMount() {
    this.seenScoped = this.app.history;
  }

  // si ricarica quando cambia la vista o quando il provider riceve nuove esecuzioni
  componentDidUpdate(_props: object, prev: HistoryState) {
    const scoped = this.app.history;
    if (this.state.allDatasets && (!prev.allDatasets || scoped !== this.seenScoped)) {
      api.runs().then((everything) => this.setState({ everything })).catch(() => this.setState({ everything: [] }));
    }
    this.seenScoped = scoped;
  }

  private reload = async () => {
    await this.app.refreshHistory();
    if (this.state.allDatasets) this.setState({ everything: await api.runs().catch(() => []) });
  };

  private remove = async (id: number) => {
    await api.deleteRun(id).catch((e: Error) => this.app.setError(e.message));
    this.reload();
  };

  private clear = async () => {
    const { allDatasets } = this.state;
    const { dataset } = this.app;
    const scope = allDatasets ? "all datasets" : `dataset ${dataset}`;
    if (!window.confirm(`Delete the saved history of ${scope}? Trained networks are kept.`)) return;
    await api.clearRuns(allDatasets ? undefined : dataset).catch((e: Error) => this.app.setError(e.message));
    this.reload();
  };

  render() {
    const { dataset, networks, history: scoped } = this.app;
    const { allDatasets, everything, action, network } = this.state;

    const all = allDatasets ? everything : scoped;
    const rows = all.filter((r) => (action === "all" || r.action === action) && (network === "all" || r.network === network));
    const filtered = rows.length !== all.length;

    return (
      <>
        <PageHead title="History" lead="Every training and test is stored in the local database. Open a run to see its full result." />

        <Card title={allDatasets ? "All datasets" : `Dataset ${dataset}`}
          hint={`${rows.length} run${rows.length === 1 ? "" : "s"}${filtered ? ` of ${all.length}` : ""}`}
          actions={
            <span className="head-actions">
              <label className="check"><input type="checkbox" checked={allDatasets} onChange={(e) => this.setState({ allDatasets: e.target.checked })} /> All datasets</label>
              <button className="secondary" disabled={!all.length} onClick={this.clear}>Clear</button>
            </span>
          }>
          <div className="filters">
            <label>Type
              <select value={action} onChange={(e) => this.setState({ action: e.target.value as HistoryState["action"] })}>
                <option value="all">All</option><option value="train">Training</option><option value="test">Test</option>
              </select>
            </label>
            <label>Network
              <select value={network} onChange={(e) => this.setState({ network: e.target.value as HistoryState["network"] })}>
                <option value="all">All</option>
                {networks.map((n) => <option key={n} value={n}>{NETWORK_LABEL[n]}</option>)}
              </select>
            </label>
            {filtered && <button className="ghost" onClick={() => this.setState({ action: "all", network: "all" })}>Reset filters</button>}
          </div>

          {all.length === 0 ? (
            <EmptyState title="No runs yet.">
              <LinkButton page="train">Train a network</LinkButton>
            </EmptyState>
          ) : rows.length === 0 ? (
            <p className="subtle">No run matches these filters.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>When</th><th>Run</th>{allDatasets && <th>Dataset</th>}<th>Mode</th>
                    <th className="num">Pre-ictal sens.</th><th className="num">spec.</th><th className="num">AUC</th>
                    <th className="num">Ictal sens.</th><th className="num">spec.</th><th className="num">AUC</th>
                    <th className="num">Time</th><th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>{when(r.created_at)}</td>
                      <td><a href={routeHref("results", r.id)}>{r.action === "train" ? "Train" : "Test"} · {NETWORK_LABEL[r.network]}</a>
                        {r.model_dataset && <span className="badge" title={`The network was trained on ${r.model_dataset}`}>trained on {r.model_dataset}</span>}</td>
                      {allDatasets && <td>{r.dataset}</td>}
                      <td>{r.classification}{r.balance ? " · balanced" : ""}</td>
                      <td className="num">{pct(r.pre_sensitivity)}</td><td className="num">{pct(r.pre_specificity)}</td><td className="num">{r.pre_auc?.toFixed(2) ?? "–"}</td>
                      <td className="num">{pct(r.ict_sensitivity)}</td><td className="num">{pct(r.ict_specificity)}</td><td className="num">{r.ict_auc?.toFixed(2) ?? "–"}</td>
                      <td className="num">{duration(r.duration_s)}</td>
                      <td><button className="ghost" onClick={() => this.remove(r.id)} aria-label={`Delete run ${r.id}`}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </>
    );
  }
}
