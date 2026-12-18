import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  api,
  type Classification,
  type DatasetInfo,
  type EvalResult,
  type Job,
  type LossPoint,
  type Network,
  type RunSummary,
  type Specification,
} from "./api";
import { LossChart, TimelineChart } from "./components/Charts";
import { MetricPanel } from "./components/Metrics";
import { NETWORK_LABEL, duration, estimateSeconds, insight, pct } from "./format";

const NETWORKS: { id: Network; blurb: string }[] = [
  { id: "multilayer", blurb: "Feed-forward 29-25-3, weighted error" },
  { id: "delays", blurb: "Layer-recurrent, delays 1:2, 10 neurons" },
  { id: "cnn", blurb: "Conv 5×5 ×20 on 29×29 windows" },
  { id: "lstm", blurb: "LSTM with 75 units" },
  { id: "autoencoder", blurb: "Two sparse autoencoders + softmax" },
];

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const when = (iso: string) => dateTime.format(new Date(iso));

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`epilessia.${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(`epilessia.${key}`, JSON.stringify(value)); } catch { /* storage non disponibile */ }
  }, [key, value]);
  return [value, setValue] as const;
}

function Card({ title, hint, actions, children, className = "" }: {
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

function ClassBar({ counts }: { counts: Record<string, number> }) {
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

type Shown = { title: string; result: EvalResult; history: LossPoint[] | null };

export default function App() {
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [dataset, setDataset] = useStored("dataset", "synthetic");
  const [balance, setBalance] = useStored("balance", false);
  const [classification, setClassification] = useStored<Classification>("classification", "point");
  const [specification, setSpecification] = useStored<Specification>("specification", "prediction");
  const [epochs, setEpochs] = useStored("epochs", 50);
  const [enc1, setEnc1] = useStored("enc1", 25);
  const [enc2, setEnc2] = useStored("enc2", 25);
  const [context, setContext] = useStored("context", true);
  const [calibrate, setCalibrate] = useStored("calibrate", true);
  const [theme, setTheme] = useStored<"auto" | "light" | "dark">("theme", "auto");
  const [allDatasets, setAllDatasets] = useState(false);

  const [saved, setSaved] = useState<Record<string, { trained_at: string; epochs: number; balance: boolean; calibrated?: boolean } | null>>({});
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [shown, setShown] = useState<Shown | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<number>();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);

  const refreshDatasets = useCallback(
    () => api.datasets().then(setDatasets).catch((e: Error) => setError(e.message)), []);
  const refreshSaved = useCallback(
    () => api.models(dataset).then(setSaved).catch(() => setSaved({})), [dataset]);
  const refreshHistory = useCallback(
    () => api.runs(allDatasets ? undefined : dataset).then(setHistory).catch(() => setHistory([])),
    [dataset, allDatasets]);

  useEffect(() => { refreshDatasets(); }, [refreshDatasets]);
  useEffect(() => { refreshSaved(); }, [refreshSaved]);
  useEffect(() => { refreshHistory(); }, [refreshHistory]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // se il dataset salvato non esiste piu' si torna al sintetico
  useEffect(() => {
    if (datasets.length && !datasets.some((d) => d.id === dataset)) setDataset("synthetic");
  }, [datasets, dataset, setDataset]);

  useEffect(() => {
    document.title = job && (job.state === "running" || job.state === "queued")
      ? `${Math.round(job.progress * 100)}% · Training…` : "Epilepsy detection & prediction";
  }, [job]);

  const running = job?.state === "queued" || job?.state === "running";
  const current = datasets.find((d) => d.id === dataset);

  const poll = (id: string, network: Network) => {
    api.job(id).then((j) => {
      setJob(j);
      if (j.state === "queued" || j.state === "running") {
        timer.current = window.setTimeout(() => poll(id, network), 700);
      } else if (j.state === "done" && j.result) {
        setShown({ title: `${NETWORK_LABEL[network]} · trained on ${dataset}`, result: j.result, history: j.history });
        refreshSaved();
        refreshHistory();
      } else if (j.state === "error") {
        setError(j.error);
      }
    }).catch((e: Error) => setError(e.message));
  };

  const train = async (network: Network) => {
    setError(null);
    if (network === "autoencoder" && enc2 > enc1) {
      setError("Number of features in the first encoder cannot be lower than in the second encoder");
      return;
    }
    try {
      const j = await api.train({ dataset, network, balance, specification, classification, epochs, enc1, enc2, context, calibrate });
      setJob(j);
      poll(j.id, network);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const test = async (network: Network) => {
    setError(null);
    setBusy(network);
    try {
      const result = await api.test({ dataset, network, balance, classification });
      setShown({ title: `${NETWORK_LABEL[network]} · tested on ${dataset}`, result, history: null });
      refreshHistory();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy("upload");
    try {
      const d = await api.upload(file);
      await refreshDatasets();
      setDataset(d.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const open = async (run: Pick<RunSummary, "id">) => {
    setError(null);
    try {
      const d = await api.run(run.id);
      setDataset(d.dataset);
      setShown({
        title: `${NETWORK_LABEL[d.network]} · ${d.action === "train" ? "trained" : "tested"} on ${d.dataset} · ${when(d.created_at)}`,
        result: d.result, history: d.history,
      });
      document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // link diretto a un'esecuzione salvata: /?run=12
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("run"));
    if (Number.isInteger(id) && id > 0) open({ id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async (id: number) => {
    await api.deleteRun(id).catch((e: Error) => setError(e.message));
    refreshHistory();
  };

  const clear = async () => {
    const scope = allDatasets ? "all datasets" : `dataset ${dataset}`;
    if (!window.confirm(`Delete the saved history of ${scope}? Trained networks are kept.`)) return;
    await api.clearRuns(allDatasets ? undefined : dataset).catch((e: Error) => setError(e.message));
    refreshHistory();
  };

  const stageHistory = job ? job.history.filter((h) => h.stage === job.stage) : [];
  const shownLoss = shown?.history?.length
    ? shown.history.filter((h) => h.stage === shown.history![shown.history!.length - 1].stage) : [];

  return (
    <main className="app">
      <header className="top">
        <div>
          <h1>Epilepsy detection &amp; prediction</h1>
          <p className="subtle">Classifies EEG feature vectors as interictal, pre-ictal or ictal.</p>
        </div>
        <button className="ghost" onClick={() => setTheme(theme === "auto" ? "light" : theme === "light" ? "dark" : "auto")}
          aria-label={`Theme: ${theme}. Click to change`}>
          Theme: {theme}
        </button>
      </header>

      {error && (
        <div className="error" role="alert">
          <span>{error}</span>
          <button className="ghost" onClick={() => setError(null)} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="grid-2">
        <Card title="Dataset" hint="Patient recordings; one 29-feature vector per second.">
          <div className="choices">
            {datasets.map((d) => (
              <label key={d.id} className={`choice ${dataset === d.id ? "on" : ""}`}>
                <input type="radio" name="dataset" checked={dataset === d.id} onChange={() => { setDataset(d.id); setShown(null); }} />
                <span>
                  <b>{d.name}</b>
                  <small>{d.error ? `Error: ${d.error}` : `${d.seizures} seizures · ${d.hours} h · ${d.samples?.toLocaleString()} vectors`}</small>
                </span>
              </label>
            ))}
          </div>
          {current?.class_counts && <ClassBar counts={current.class_counts} />}
          <label className="link-button">
            {busy === "upload" ? "Uploading…" : "+ Upload .mat (FeatVectSel, Trg)"}
            <input type="file" accept=".mat" hidden disabled={busy === "upload"}
              onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </Card>

        <Card title="Options" hint="Applied to every training and test below.">
          <div className="options">
            <label className="toggle">
              <input type="checkbox" role="switch" checked={balance} onChange={(e) => setBalance(e.target.checked)} />
              <span><b>Balance training set</b><small>As many interictal as seizure samples. The test set is never balanced.</small></span>
            </label>
            <label className="toggle">
              <input type="checkbox" role="switch" checked={context} onChange={(e) => setContext(e.target.checked)} />
              <span><b>Temporal context</b><small>Adds a 30 s average and the drift from the last 30 min (past only). Helps prediction; not used by the CNN.</small></span>
            </label>
            <label className="toggle">
              <input type="checkbox" role="switch" checked={calibrate} onChange={(e) => setCalibrate(e.target.checked)} />
              <span><b>Calibrate threshold</b><small>Tunes the decision threshold on a held-out validation block.</small></span>
            </label>
            <fieldset>
              <legend>Classification</legend>
              {(["point", "group"] as const).map((c) => (
                <label key={c} className="radio">
                  <input type="radio" name="classification" checked={classification === c} onChange={() => setClassification(c)} />
                  <span>{c === "point" ? "Point" : "Group"}<small>{c === "point" ? "each vector on its own" : "needs 9 of 10 consecutive agreeing points"}</small></span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Specification</legend>
              {(["prediction", "detection", "none"] as const).map((s) => (
                <label key={s} className="radio">
                  <input type="radio" name="specification" checked={specification === s} onChange={() => setSpecification(s)} />
                  <span>{s[0].toUpperCase() + s.slice(1)}</span>
                </label>
              ))}
              <small className="subtle">Weights the error of the Multilayer networks only.</small>
            </fieldset>
            <div>
              <label className="field">
                Epochs
                <input type="number" min={1} max={1000} value={epochs}
                  onChange={(e) => setEpochs(Math.min(1000, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
              </label>
              <div className="presets">
                {([["Quick", 10], ["Standard", 50], ["Thorough", 200]] as const).map(([label, n]) => (
                  <button key={label} className={`secondary ${epochs === n ? "on" : ""}`} onClick={() => setEpochs(n)}>{label} · {n}</button>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card title="Networks" hint={`Trained networks are saved per dataset (${dataset}); training again replaces them.`}>
        <ul className="networks">
          {NETWORKS.map((n) => {
            const meta = saved[n.id];
            return (
              <li key={n.id}>
                <div className="net-main">
                  <b>{NETWORK_LABEL[n.id]}</b>
                  <small>{n.blurb}</small>
                  {n.id === "autoencoder" && (
                    <span className="inline-fields">
                      <label>1st encoder
                        <select value={enc1} onChange={(e) => setEnc1(Number(e.target.value))}>
                          {[25, 20, 15].map((v) => <option key={v}>{v}</option>)}
                        </select>
                      </label>
                      <label>2nd encoder
                        <select value={enc2} onChange={(e) => setEnc2(Number(e.target.value))}>
                          {[25, 20, 15, 10].map((v) => <option key={v}>{v}</option>)}
                        </select>
                      </label>
                    </span>
                  )}
                </div>
                <span className={`status ${meta ? "ready" : ""}`}>
                  {meta ? `✓ Trained ${when(meta.trained_at)} · ${meta.epochs} epochs${meta.balance ? " · balanced" : ""}` : "Not trained"}
                  {meta && meta.calibrated === undefined && (
                    <span className="badge" title="Saved with the old min-max preprocessing; train again for the improved pipeline">legacy</span>
                  )}
                </span>
                <div className="net-actions">
                  {(() => {
                    const est = estimateSeconds(
                      history.filter((r) => r.action === "train" && r.network === n.id && r.dataset === dataset), epochs);
                    return est ? <span className="estimate">~{duration(est)}</span> : null;
                  })()}
                  <button disabled={!!running} onClick={() => train(n.id)}>Train</button>
                  <button className="secondary" disabled={!meta || !!busy || !!running} onClick={() => test(n.id)}>
                    {busy === n.id ? "Testing…" : "Test"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {job && (
        <Card title={`Training ${job.label}`} hint={job.state === "running" && job.stage ? job.stage : job.state}
          actions={running ? <button className="secondary" onClick={() => api.cancel(job.id)}>Cancel</button> : undefined}>
          <div className="progress-row">
            <progress value={job.progress} max={1} aria-label="Training progress" />
            <span>{Math.round(job.progress * 100)}%</span>
          </div>
          <LossChart history={stageHistory} />
        </Card>
      )}

      <Card title={shown ? shown.title : "Results"} className="results"
        hint={shown ? undefined : "Train or test a network to see sensitivity, specificity and the confusion matrix."}>
        <div id="results" />
        <div className="grid-2">
          <MetricPanel title="Pre-ictal" subtitle="Prediction: a seizure is coming" m={shown?.result.preictal ?? null} />
          <MetricPanel title="Ictal" subtitle="Detection: a seizure is happening" m={shown?.result.ictal ?? null} />
        </div>
        {shown && (
          <>
            <p className="subtle">
              Test set: {shown.result.n_test.toLocaleString()} points — {shown.result.support.interictal.toLocaleString()} interictal,{" "}
              {shown.result.support.preictal.toLocaleString()} pre-ictal, {shown.result.support.ictal.toLocaleString()} ictal.
              {shown.result.alarms && ` Group mode raised ${shown.result.alarms.preictal} pre-ictal and ${shown.result.alarms.ictal} ictal alarms.`}
            </p>
            {(() => {
              const notes = [insight("Pre-ictal", shown.result.preictal), insight("Ictal", shown.result.ictal)].filter(Boolean);
              return notes.length ? <ul className="insights" role="note">{notes.map((n) => <li key={n}>{n}</li>)}</ul> : null;
            })()}
            <h3>Actual vs predicted over the test set</h3>
            <TimelineChart timeline={shown.result.timeline} />
            {shownLoss.length > 1 && (<><h3>Training loss</h3><LossChart history={shownLoss} /></>)}
          </>
        )}
      </Card>

      <Card title="History" hint="Every training and test is stored in the local database."
        actions={
          <span className="head-actions">
            <label className="check"><input type="checkbox" checked={allDatasets} onChange={(e) => setAllDatasets(e.target.checked)} /> All datasets</label>
            <button className="secondary" disabled={!history.length} onClick={clear}>Clear</button>
          </span>
        }>
        {history.length === 0 ? (
          <p className="subtle">No runs yet.</p>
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
                {history.map((r) => (
                  <tr key={r.id}>
                    <td>{when(r.created_at)}</td>
                    <td><button className="link" onClick={() => open(r)}>{r.action === "train" ? "Train" : "Test"} · {NETWORK_LABEL[r.network]}</button></td>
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
    </main>
  );
}
