import { useCallback, useEffect, useState } from "react";
import { api, type Network, type RunSummary } from "../api";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, duration, pct } from "../format";
import { routeHref } from "../router";
import { NETWORKS, useApp, when } from "../state";

export default function HistoryPage() {
  const { dataset, history: scoped, refreshHistory, setError } = useApp();
  const [allDatasets, setAllDatasets] = useState(false);
  const [everything, setEverything] = useState<RunSummary[]>([]);
  const [action, setAction] = useState<"all" | "train" | "test">("all");
  const [network, setNetwork] = useState<Network | "all">("all");

  const reload = useCallback(async () => {
    await refreshHistory();
    if (allDatasets) setEverything(await api.runs().catch(() => []));
  }, [allDatasets, refreshHistory]);

  // si ricarica quando cambia la vista o quando il provider riceve nuove esecuzioni
  useEffect(() => {
    if (allDatasets) api.runs().then(setEverything).catch(() => setEverything([]));
  }, [allDatasets, scoped]);

  const all = allDatasets ? everything : scoped;
  const rows = all.filter((r) => (action === "all" || r.action === action) && (network === "all" || r.network === network));
  const filtered = rows.length !== all.length;

  const remove = async (id: number) => {
    await api.deleteRun(id).catch((e: Error) => setError(e.message));
    reload();
  };

  const clear = async () => {
    const scope = allDatasets ? "all datasets" : `dataset ${dataset}`;
    if (!window.confirm(`Delete the saved history of ${scope}? Trained networks are kept.`)) return;
    await api.clearRuns(allDatasets ? undefined : dataset).catch((e: Error) => setError(e.message));
    reload();
  };

  return (
    <>
      <PageHead title="History" lead="Every training and test is stored in the local database. Open a run to see its full result." />

      <Card title={allDatasets ? "All datasets" : `Dataset ${dataset}`}
        hint={`${rows.length} run${rows.length === 1 ? "" : "s"}${filtered ? ` of ${all.length}` : ""}`}
        actions={
          <span className="head-actions">
            <label className="check"><input type="checkbox" checked={allDatasets} onChange={(e) => setAllDatasets(e.target.checked)} /> All datasets</label>
            <button className="secondary" disabled={!all.length} onClick={clear}>Clear</button>
          </span>
        }>
        <div className="filters">
          <label>Type
            <select value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
              <option value="all">All</option><option value="train">Training</option><option value="test">Test</option>
            </select>
          </label>
          <label>Network
            <select value={network} onChange={(e) => setNetwork(e.target.value as typeof network)}>
              <option value="all">All</option>
              {NETWORKS.map((n) => <option key={n.id} value={n.id}>{NETWORK_LABEL[n.id]}</option>)}
            </select>
          </label>
          {filtered && <button className="ghost" onClick={() => { setAction("all"); setNetwork("all"); }}>Reset filters</button>}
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
                    <td><a href={routeHref("results", r.id)}>{r.action === "train" ? "Train" : "Test"} · {NETWORK_LABEL[r.network]}</a></td>
                    {allDatasets && <td>{r.dataset}</td>}
                    <td>{r.classification}{r.balance ? " · balanced" : ""}</td>
                    <td className="num">{pct(r.pre_sensitivity)}</td><td className="num">{pct(r.pre_specificity)}</td><td className="num">{r.pre_auc?.toFixed(2) ?? "–"}</td>
                    <td className="num">{pct(r.ict_sensitivity)}</td><td className="num">{pct(r.ict_specificity)}</td><td className="num">{r.ict_auc?.toFixed(2) ?? "–"}</td>
                    <td className="num">{duration(r.duration_s)}</td>
                    <td><button className="ghost" onClick={() => remove(r.id)} aria-label={`Delete run ${r.id}`}>×</button></td>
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
