import { Component } from "react";
import { api, type RunBrief, type SavedNetwork } from "../api";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, duration, pct } from "../format";
import { routeHref } from "../router";
import { AppComponent, NETWORK_BLURB, type SavedModels, when } from "../state";

interface NetworksState {
  allDatasets: boolean;
  items: SavedNetwork[] | null; // null = caricamento
  error: string | null;
}

const perHour = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v < 10 ? v.toFixed(1) : Math.round(v).toString());
const auc = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(2));

/** Risultato con cui descrivere la rete: quello registrato al training (stesso split e stessa regola). */
function resultOf(n: SavedNetwork): RunBrief | null {
  return n.train_run ?? n.test_run;
}

/** Indici dei valori migliori di una colonna (piu' alto = meglio, o piu' basso se `lower`). */
function best(vals: (number | null | undefined)[], lower = false): Set<number> {
  const ok = vals.filter((v): v is number => v !== null && v !== undefined);
  if (ok.length < 2) return new Set();
  const target = lower ? Math.min(...ok) : Math.max(...ok);
  return new Set(vals.flatMap((v, i) => (v === target ? [i] : [])));
}

export default class NetworksPage extends AppComponent<object, NetworksState> {
  state: NetworksState = { allDatasets: false, items: null, error: null };
  private lastSaved: SavedModels | null = null;
  private lastDataset: string | null = null;
  private request = 0;

  componentDidMount() {
    this.load();
  }

  componentDidUpdate(_p: object, prev: NetworksState) {
    // si ricarica quando cambia la vista, il dataset o l'elenco delle reti salvate (fine di un training)
    if (prev.allDatasets !== this.state.allDatasets || this.lastDataset !== this.app.dataset || this.lastSaved !== this.app.saved) {
      this.load();
    }
  }

  private load() {
    this.lastSaved = this.app.saved;
    this.lastDataset = this.app.dataset;
    const id = ++this.request;
    api.saved(this.state.allDatasets ? undefined : this.app.dataset)
      .then((items) => { if (id === this.request) this.setState({ items, error: null }); })
      .catch((e: Error) => { if (id === this.request) this.setState({ items: [], error: e.message }); });
  }

  private remove = async (n: SavedNetwork) => {
    if (!window.confirm(`Delete the saved ${NETWORK_LABEL[n.network]} network of “${n.dataset}”? Its runs stay in the history.`)) return;
    try {
      await api.deleteModel(n.dataset, n.network);
      await this.app.refreshSaved();
    } catch (e) {
      this.app.setError((e as Error).message);
    }
    this.load();
  };

  render() {
    const { dataset, running } = this.app;
    const { allDatasets, items, error } = this.state;
    const list = items ?? [];

    return (
      <>
        <PageHead title="Saved networks"
          lead="Every trained network, with its architecture, the settings it was trained with and how it performed on the test set."
          actions={<LinkButton page="train">Train networks</LinkButton>} />

        <Card title={allDatasets ? "All datasets" : `Dataset ${dataset}`}
          hint={items === null ? "Loading…" : `${list.length} saved network${list.length === 1 ? "" : "s"}`}
          actions={
            <label className="check">
              <input type="checkbox" checked={allDatasets} onChange={(e) => this.setState({ allDatasets: e.target.checked })} /> All datasets
            </label>
          }>
          {error && <p className="subtle" role="alert">{error}</p>}
          {items !== null && list.length === 0 ? (
            <EmptyState title={running ? "A training is running: the network appears here as soon as it is saved." : "No network saved yet."}>
              <LinkButton page="train">{running ? "Follow the training" : "Train a network"}</LinkButton>
            </EmptyState>
          ) : list.length > 0 && <CompareTable items={list} showDataset={allDatasets} />}
        </Card>

        {list.length > 0 && (
          <div className="net-cards">
            {list.map((n) => <NetworkCard key={`${n.dataset}/${n.network}`} n={n} onDelete={this.remove} busy={running} />)}
          </div>
        )}
      </>
    );
  }
}

class CompareTable extends Component<{ items: SavedNetwork[]; showDataset: boolean }> {
  render() {
    const { items, showDataset } = this.props;
    const r = items.map(resultOf);
    const bPre = best(r.map((x) => x?.preictal.auc));
    const bIct = best(r.map((x) => x?.ictal.auc));
    const bFaP = best(r.map((x) => x?.events?.preictal.fa_per_hour), true);
    const bFaI = best(r.map((x) => x?.events?.ictal.fa_per_hour), true);
    const mark = (set: Set<number>, i: number, text: string) => (set.has(i) ? <b className="best" title="Best of the list">{text}</b> : text);
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Network</th>{showDataset && <th>Dataset</th>}<th>Trained</th><th className="num">Epochs</th><th className="num">Params</th>
              <th className="num" title="Pre-ictal AUC (0.5 = chance)">Pre AUC</th>
              <th className="num" title="Seizures with a pre-ictal alarm in the 15 min before onset">Predicted</th>
              <th className="num" title="False pre-ictal alarms per hour">FA/h</th>
              <th className="num" title="Ictal AUC">Ict AUC</th>
              <th className="num" title="Seizures with an ictal alarm during the seizure">Detected</th>
              <th className="num" title="False ictal alarms per hour">FA/h</th>
              <th className="num">Train time</th>
            </tr>
          </thead>
          <tbody>
            {items.map((n, i) => {
              const res = r[i];
              const ev = res?.events;
              return (
                <tr key={`${n.dataset}/${n.network}`}>
                  <td><a href={`#net-${n.dataset}-${n.network}`}>{NETWORK_LABEL[n.network]}</a></td>
                  {showDataset && <td>{n.dataset}</td>}
                  <td>{when(n.meta.trained_at)}</td>
                  <td className="num">{n.meta.epochs}</td>
                  <td className="num">{n.parameters.toLocaleString()}</td>
                  <td className="num">{mark(bPre, i, auc(res?.preictal.auc))}</td>
                  <td className="num">{ev ? `${ev.preictal.predicted}/${ev.preictal.seizures}` : "–"}</td>
                  <td className="num">{mark(bFaP, i, perHour(ev?.preictal.fa_per_hour))}</td>
                  <td className="num">{mark(bIct, i, auc(res?.ictal.auc))}</td>
                  <td className="num">{ev ? `${ev.ictal.detected}/${ev.ictal.seizures}` : "–"}</td>
                  <td className="num">{mark(bFaI, i, perHour(ev?.ictal.fa_per_hour))}</td>
                  <td className="num">{duration(n.train_run?.duration_s)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="subtle note">Results on the test set recorded when each network was trained. Bold = best of the list.
          “–” = not available (networks saved by an older version).</p>
      </div>
    );
  }
}

class NetworkCard extends AppComponent<{ n: SavedNetwork; onDelete: (n: SavedNetwork) => void; busy: boolean }> {
  private useDataset = () => {
    if (this.app.dataset !== this.props.n.dataset) this.app.selectDataset(this.props.n.dataset);
  };

  render() {
    const { n, onDelete, busy } = this.props;
    const m = n.meta;
    const res = resultOf(n);
    const ev = res?.events;
    const d = m.decision;
    const chips = [
      m.split === "seizures" ? "split by seizures" : "split by time",
      m.balance ? "balanced" : "not balanced",
      m.context && m.context.length ? "temporal context" : "no context",
      m.calibrated ? "calibrated" : "not calibrated",
      m.specification !== "none" ? `weighted for ${m.specification}` : null,
      n.network === "lstm" && m.seq_len && m.seq_len > 1 ? `${m.seq_len} s sequences` : null,
      n.legacy ? "legacy preprocessing" : null,
    ].filter(Boolean) as string[];

    return (
      <Card title={NETWORK_LABEL[n.network]} hint={`${n.dataset} · trained ${when(m.trained_at)}`} className="net-card"
        actions={<button className="ghost" disabled={busy} onClick={() => onDelete(n)} aria-label={`Delete ${NETWORK_LABEL[n.network]} of ${n.dataset}`}>Delete</button>}>
        <span id={`net-${n.dataset}-${n.network}`} />
        <p className="arch"><code>{n.architecture}</code></p>
        <p className="subtle">{NETWORK_BLURB[n.network]}</p>
        <ul className="chips">{chips.map((c) => <li key={c}>{c}</li>)}</ul>

        <dl className="facts">
          <div><dt>Parameters</dt><dd>{n.parameters.toLocaleString()}</dd></div>
          <div><dt>Inputs</dt><dd>{n.inputs}{n.inputs !== n.base_features ? ` (${n.base_features} + context)` : ""}</dd></div>
          <div><dt>Epochs</dt><dd>{m.epochs}</dd></div>
          <div><dt>Training time</dt><dd>{duration(n.train_run?.duration_s)}</dd></div>
          {n.network === "autoencoder" && <div><dt>Encoders</dt><dd>{m.enc1} → {m.enc2}</dd></div>}
          <div><dt>Decision</dt><dd>{d?.rule === "thresholds" && d.thresholds && d.smooth_s
            ? `thresholds ${d.thresholds.preictal.toFixed(2)} / ${d.thresholds.ictal.toFixed(2)}, smoothing ${d.smooth_s.preictal} s / ${d.smooth_s.ictal} s`
            : "argmax"}</dd></div>
          <div><dt>File</dt><dd>{n.file_kb} KB</dd></div>
        </dl>

        {res ? (
          <div className="grid-2 tight">
            <div className="mini">
              <h4><i className="key-box" style={{ background: "var(--s1)" }} /> Prediction</h4>
              <p>Sens. <b>{pct(res.preictal.sensitivity)}</b> · spec. <b>{pct(res.preictal.specificity)}</b> · AUC <b>{auc(res.preictal.auc)}</b></p>
              {ev && <p className="subtle">{ev.preictal.predicted}/{ev.preictal.seizures} seizures predicted · {perHour(ev.preictal.fa_per_hour)} false alarms/h</p>}
            </div>
            <div className="mini">
              <h4><i className="key-box" style={{ background: "var(--s2)" }} /> Detection</h4>
              <p>Sens. <b>{pct(res.ictal.sensitivity)}</b> · spec. <b>{pct(res.ictal.specificity)}</b> · AUC <b>{auc(res.ictal.auc)}</b></p>
              {ev && <p className="subtle">{ev.ictal.detected}/{ev.ictal.seizures} seizures detected · {perHour(ev.ictal.fa_per_hour)} false alarms/h
                {ev.ictal.mean_latency_s !== null && ` · after ${duration(ev.ictal.mean_latency_s)}`}</p>}
            </div>
          </div>
        ) : <p className="subtle">No result recorded for this network (the history may have been cleared).</p>}

        <div className="card-actions">
          {res && <a className="btn secondary" href={routeHref("results", res.id)}>Full results</a>}
          {/* Test e Train lavorano sul dataset selezionato: prima si passa a quello della rete */}
          <a className="btn secondary" href={routeHref("test")} onClick={this.useDataset}>Test</a>
          <a className="btn secondary" href={routeHref("train")} onClick={this.useDataset}>Retrain</a>
        </div>
      </Card>
    );
  }
}
