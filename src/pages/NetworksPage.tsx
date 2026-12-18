import { Component, type ReactNode } from "react";
import { api, type SavedNetwork } from "../api";
import NetworkDiagram from "../components/NetworkDiagram";
import NetworkFilters from "../components/NetworkFilters";
import VersionCompare, { DeltaValue } from "../components/VersionCompare";
import VersionNotes from "../components/VersionNotes";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, auc, duration, pct, perHour } from "../format";
import {
  DEFAULT_FILTERS, filterNetworks, filtersActive, pairKey, resultOf, sortNetworks, versionDeltas, versionKey,
  type NetworksFilters, type Sort, type SortKey, type VersionDelta,
} from "../networks";
import { routeHref } from "../router";
import { AppComponent, NETWORK_BLURB, type SavedModels, when } from "../state";

interface NetworksState {
  items: SavedNetwork[] | null; // null = caricamento
  error: string | null;
  filters: NetworksFilters;
  sort: Sort;
  compare: string[]; // versionKey delle righe da confrontare (al massimo 2)
  editing: string | null; // versionKey della versione di cui si modificano etichetta e note
  chosen: Record<string, string>; // coppia dataset/rete -> versionKey mostrata nella scheda
}

/** Indici dei valori migliori di una colonna (piu' alto = meglio, o piu' basso se `lower`). */
function best(vals: (number | null | undefined)[], lower = false): Set<number> {
  const ok = vals.filter((v): v is number => v !== null && v !== undefined);
  if (ok.length < 2) return new Set();
  const target = lower ? Math.min(...ok) : Math.max(...ok);
  return new Set(vals.flatMap((v, i) => (v === target ? [i] : [])));
}

/** Nome di una versione: etichetta e data. */
const versionText = (n: SavedNetwork) => `${n.label ? `${n.label} · ` : ""}${when(n.meta.trained_at)}`;
const cardId = (n: SavedNetwork) => `net-card-${n.dataset}-${n.network}`;

export default class NetworksPage extends AppComponent<object, NetworksState> {
  state: NetworksState = {
    items: null, error: null, filters: this.app.networksFilters, sort: { key: "trained", dir: "desc" },
    compare: [], editing: null, chosen: {},
  };
  private lastSaved: SavedModels | null = null;
  private request = 0;

  componentDidMount() {
    this.load();
  }

  componentDidUpdate() {
    // si ricarica quando cambiano le reti salvate (fine di un training o cambio di dataset)
    if (this.lastSaved !== this.app.saved) this.load();
  }

  private get withVersions() {
    return this.app.features.includes("model_versions");
  }

  private load() {
    this.lastSaved = this.app.saved;
    const id = ++this.request;
    // si carica sempre tutto: dataset, reti, date e AUC si filtrano nel client
    api.saved(undefined, { versions: "all" })
      .then((items) => { if (id === this.request) this.setState({ items, error: null }); })
      .catch((e: Error) => { if (id === this.request) this.setState({ items: [], error: e.message }); });
  }

  private setFilters = (filters: NetworksFilters) => {
    this.setState({ filters });
    this.app.setNetworksFilters(filters);
  };

  private sortBy = (key: SortKey) => {
    this.setState((s) => ({
      sort: s.sort.key === key
        ? { key, dir: s.sort.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "network" || key === "dataset" || key === "preFa" || key === "ictFa" || key === "time" ? "asc" : "desc" },
    }));
  };

  private toggleCompare = (n: SavedNetwork, on: boolean) => {
    const k = versionKey(n);
    this.setState((s) => ({ compare: on ? (s.compare.length < 2 ? [...s.compare, k] : s.compare) : s.compare.filter((x) => x !== k) }));
  };

  /** Porta alla scheda della rete (con la versione della riga) senza toccare l'hash: il router lo leggerebbe come pagina. */
  private locate = (n: SavedNetwork) => {
    this.setState((s) => ({ chosen: { ...s.chosen, [pairKey(n)]: versionKey(n) } }), () => {
      const el = document.getElementById(cardId(n));
      el?.scrollIntoView({ block: "start" });
      el?.focus();
    });
  };

  private remove = async (n: SavedNetwork) => {
    const versioned = this.withVersions && n.version !== undefined;
    const text = versioned
      ? `Delete this version of the ${NETWORK_LABEL[n.network]} of “${n.dataset}” (${versionText(n)})? Its runs stay in the history.`
      : `Delete the saved ${NETWORK_LABEL[n.network]} network of “${n.dataset}”? Its runs stay in the history.`;
    if (!window.confirm(text)) return;
    try {
      if (versioned) {
        await api.deleteVersion(n.dataset, n.network, n.version!);
        this.app.unpin(n.dataset, n.network, n.version);
      } else {
        await api.deleteModel(n.dataset, n.network);
      }
      this.setState((s) => ({ compare: s.compare.filter((k) => k !== versionKey(n)), editing: null }));
      await this.app.refreshSaved();
    } catch (e) {
      this.app.setError((e as Error).message);
    }
    this.load();
  };

  private useForTest = (n: SavedNetwork) => {
    if (!this.withVersions || n.version === undefined) {
      if (this.app.dataset !== n.dataset) this.app.selectDataset(n.dataset);
    } else if (n.current) {
      // la versione corrente e' quella di default: basta togliere un eventuale pin
      if (this.app.dataset !== n.dataset) this.app.selectDataset(n.dataset);
      this.app.unpin(n.dataset, n.network);
    } else {
      this.app.pinVersion(n);
    }
  };

  private retrain = (n: SavedNetwork) => this.app.retrainFrom(n);

  private onNotesSaved = () => {
    this.setState({ editing: null });
    this.load();
  };

  render() {
    const { dataset, datasets, running } = this.app;
    const { items, error, filters, sort, compare, editing, chosen } = this.state;
    const versions = this.withVersions;
    const all = items ?? [];
    // le differenze si calcolano sull'elenco completo: i filtri non devono cambiare il "precedente"
    const deltas = versions ? versionDeltas(all) : new Map<string, VersionDelta>();
    const visible = sortNetworks(filterNetworks(all, filters, dataset), sort);
    const byKey = new Map(all.map((n) => [versionKey(n), n]));
    const compared = compare.map((k) => byKey.get(k)).filter((n): n is SavedNetwork => n !== undefined);

    // una scheda per coppia dataset/rete, nell'ordine in cui compaiono nella tabella
    const groups = new Map<string, SavedNetwork[]>();
    for (const n of visible) groups.set(pairKey(n), [...(groups.get(pairKey(n)) ?? []), n]);

    const scopeTitle = filters.scope === "all" ? "All datasets" : `Dataset ${filters.scope === "id" ? filters.datasetId : dataset}`;
    const unit = versions ? "version" : "network";

    return (
      <>
        <PageHead title="Saved networks"
          lead="Every trained network, with its architecture, the settings it was trained with and how it performed on the test set."
          actions={<LinkButton page="train">Train networks</LinkButton>} />

        <Card title={scopeTitle}
          hint={items === null ? "Loading…" : `${visible.length}${visible.length !== all.length ? ` of ${all.length}` : ""} saved ${unit}${visible.length === 1 ? "" : "s"}`}>
          <NetworkFilters filters={filters} datasets={datasets} currentDataset={dataset} onChange={this.setFilters} />
          {error && <p className="subtle" role="alert">{error}</p>}
          {items !== null && all.length === 0 ? (
            <EmptyState title={running ? "A training is running: the network appears here as soon as it is saved." : "No network saved yet."}>
              <LinkButton page="train">{running ? "Follow the training" : "Train a network"}</LinkButton>
            </EmptyState>
          ) : items !== null && visible.length === 0 ? (
            <EmptyState title="No saved network matches these filters.">
              {filtersActive(filters) && <button className="secondary" onClick={() => this.setFilters({ ...DEFAULT_FILTERS, networks: [...DEFAULT_FILTERS.networks] })}>Reset filters</button>}
            </EmptyState>
          ) : visible.length > 0 && (
            <CompareTable items={visible} sort={sort} onSort={this.sortBy} deltas={deltas} versions={versions}
              showDataset={new Set(visible.map((n) => n.dataset)).size > 1} compare={compare}
              onToggle={this.toggleCompare} onLocate={this.locate} />
          )}
        </Card>

        {compared.length === 2 && (
          <VersionCompare a={compared[0]} b={compared[1]} onClose={() => this.setState({ compare: [] })} />
        )}

        {groups.size > 0 && (
          <div className="net-cards">
            {[...groups.entries()].map(([key, group]) => {
              const n = group.find((g) => versionKey(g) === chosen[key]) ?? group.find((g) => g.current) ?? group[0];
              return (
                <div key={key} id={cardId(n)} tabIndex={-1} className="net-card-wrap">
                  <NetworkCard n={n} group={group} versions={versions} delta={deltas.get(versionKey(n))} busy={running}
                    editing={editing === versionKey(n)}
                    onChoose={(k) => this.setState((s) => ({ chosen: { ...s.chosen, [key]: k }, editing: null }))}
                    onDelete={this.remove} onUse={this.useForTest} onRetrain={this.retrain}
                    onEdit={(on) => this.setState({ editing: on ? versionKey(n) : null })} onSaved={this.onNotesSaved} />
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  }
}

interface TableProps {
  items: SavedNetwork[];
  showDataset: boolean;
  sort: Sort;
  onSort: (key: SortKey) => void;
  deltas: Map<string, VersionDelta>;
  versions: boolean;
  compare: string[];
  onToggle: (n: SavedNetwork, on: boolean) => void;
  onLocate: (n: SavedNetwork) => void;
}

class CompareTable extends Component<TableProps> {
  private header(key: SortKey, label: string, title?: string, num = true): ReactNode {
    const { sort, onSort } = this.props;
    const active = sort.key === key;
    return (
      <th className={num ? "num" : undefined} title={title} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button className="link" onClick={() => onSort(key)}>{label}{active ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</button>
      </th>
    );
  }

  render() {
    const { items, showDataset, deltas, versions, compare, onToggle, onLocate } = this.props;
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
              <th><span className="sr">Compare</span></th>
              {this.header("network", "Network", undefined, false)}
              {showDataset && this.header("dataset", "Dataset", undefined, false)}
              {this.header("trained", "Trained", undefined, false)}
              {this.header("epochs", "Epochs")}
              {this.header("params", "Params")}
              {this.header("preAuc", "Pre AUC", "Pre-ictal AUC (0.5 = chance)")}
              {this.header("predicted", "Predicted", "Seizures with a pre-ictal alarm in the 15 min before onset")}
              {this.header("preFa", "FA/h", "False pre-ictal alarms per hour")}
              {this.header("ictAuc", "Ict AUC", "Ictal AUC")}
              {this.header("detected", "Detected", "Seizures with an ictal alarm during the seizure")}
              {this.header("ictFa", "FA/h", "False ictal alarms per hour")}
              {this.header("time", "Train time")}
              {versions && <th title="Change of the AUC against the previous version of the same network">Δ vs previous</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((n, i) => {
              const res = r[i];
              const ev = res?.events;
              const key = versionKey(n);
              const checked = compare.includes(key);
              const d = deltas.get(key);
              return (
                <tr key={key}>
                  <td>
                    <input type="checkbox" checked={checked} disabled={!checked && compare.length >= 2}
                      aria-label={`Compare ${NETWORK_LABEL[n.network]} of ${n.dataset}, ${versionText(n)}`}
                      onChange={(e) => onToggle(n, e.target.checked)} />
                  </td>
                  <td>
                    <button className="link" onClick={() => onLocate(n)} title="Show the network card">{NETWORK_LABEL[n.network]}</button>
                    {n.label && <span className="badge">{n.label}</span>}
                    {n.current && <span className="badge">current</span>}
                  </td>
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
                  {versions && <td className="delta-cell"><DeltaCell delta={d} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="subtle note">Results on the test set recorded when each network was trained. Bold = best of the list.
          “–” = not available (networks saved by an older version). Tick two rows to compare them.</p>
      </div>
    );
  }
}

/** Differenza delle due AUC rispetto alla versione precedente; se non sono confrontabili lo dice. */
class DeltaCell extends Component<{ delta: VersionDelta | undefined }> {
  render() {
    const { delta } = this.props;
    if (!delta) return <span className="subtle">–</span>;
    if (!delta.comparable) {
      return <span className="delta none" title={delta.reasons.join("; ")}>Not comparable<span className="sr">: {delta.reasons.join("; ")}</span></span>;
    }
    return (
      <span className="delta-pair">
        <span>Pre <DeltaValue value={delta.preAuc} /></span>
        <span>Ict <DeltaValue value={delta.ictAuc} /></span>
      </span>
    );
  }
}

interface CardProps {
  n: SavedNetwork;
  group: SavedNetwork[];
  versions: boolean;
  delta: VersionDelta | undefined;
  busy: boolean;
  editing: boolean;
  onChoose: (key: string) => void;
  onDelete: (n: SavedNetwork) => void;
  onUse: (n: SavedNetwork) => void;
  onRetrain: (n: SavedNetwork) => void;
  onEdit: (on: boolean) => void;
  onSaved: () => void;
}

class NetworkCard extends AppComponent<CardProps> {
  private use = () => this.props.onUse(this.props.n);
  private retrain = () => this.props.onRetrain(this.props.n);

  render() {
    const { n, group, versions, delta, busy, editing, onChoose, onDelete, onEdit, onSaved } = this.props;
    const m = n.meta;
    const res = resultOf(n);
    const ev = res?.events;
    const d = m.decision;
    const versioned = versions && n.version !== undefined;
    const pinned = this.app.pinned[`${n.dataset}/${n.network}`];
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
      <Card title={NETWORK_LABEL[n.network]} hint={`${n.dataset} · trained ${when(m.trained_at)}${n.label ? ` · ${n.label}` : ""}`} className="net-card"
        actions={
          <button className="ghost" disabled={busy} onClick={() => onDelete(n)}
            aria-label={`${versioned ? "Delete version of" : "Delete"} ${NETWORK_LABEL[n.network]} of ${n.dataset}`}>
            {versioned ? "Delete version" : "Delete"}
          </button>
        }>
        {versioned && group.length > 1 && (
          <label className="nd-version-pick">Version
            <select value={versionKey(n)} onChange={(e) => onChoose(e.target.value)}>
              {group.map((g) => <option key={versionKey(g)} value={versionKey(g)}>{versionText(g)}{g.current ? " (current)" : ""}</option>)}
            </select>
          </label>
        )}
        {versioned && (n.current || pinned?.version === n.version) && (
          <p className="subtle">
            {n.current && <span className="badge">current</span>}
            {pinned?.version === n.version && <span className="badge">used for tests</span>}
          </p>
        )}

        <NetworkDiagram n={n} />
        <p className="subtle">{NETWORK_BLURB[n.network]}</p>
        {n.notes && <p className="nd-note-text">{n.notes}</p>}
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

        {delta && (
          <p className="subtle nd-delta-line">
            Against the previous version ({versionText(delta.previous)}):{" "}
            {delta.comparable ? (
              <>pre-ictal AUC <DeltaValue value={delta.preAuc} /> · ictal AUC <DeltaValue value={delta.ictAuc} /> ·
                false alarms/h <DeltaValue value={delta.preFa} digits={1} lowerIsBetter /> / <DeltaValue value={delta.ictFa} digits={1} lowerIsBetter /></>
            ) : <>not comparable ({delta.reasons.join("; ")}).</>}
          </p>
        )}

        {editing && <VersionNotes n={n} onSaved={onSaved} onCancel={() => onEdit(false)} />}

        <div className="card-actions">
          {res && <a className="btn secondary" href={routeHref("results", res.id)}>Full results</a>}
          {/* Test e Train lavorano sul dataset selezionato: prima si passa a quello della rete */}
          <a className="btn secondary" href={routeHref("test")} onClick={this.use}>{versioned ? "Use for Test" : "Test"}</a>
          <a className="btn secondary" href={routeHref("train")} onClick={this.retrain}>Retrain</a>
          {versioned && !editing && <button className="secondary" onClick={() => onEdit(true)}>Edit label and notes</button>}
        </div>
      </Card>
    );
  }
}
