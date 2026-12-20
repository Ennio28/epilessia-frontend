import type { Job, Network } from "../api";
import { LossChart } from "../components/Charts";
import { OptimizerSettings } from "../components/OptimizerSettings";
import { Card, LinkButton, PageHead, Toggle } from "../components/ui";
import { NETWORK_LABEL, duration, estimateSeconds, progressNote, queueNote } from "../format";
import { routeHref } from "../router";
import { AppComponent, NETWORK_BLURB, when } from "../state";

// secondi per epoca ogni 100.000 vettori di training, misurati su un paziente reale (stima di massima
// usata solo finche' una rete non e' mai stata addestrata su quel dataset)
const SECONDS_PER_EPOCH_100K: Record<Network, number> = {
  multilayer: 0.7, delays: 3.5, cnn: 0.3, lstm: 1.7, autoencoder: 1.7,
};

/** "Autoencoder 1 · epoch 12/50 · val loss 0.139 · 1m 02s elapsed · ~2m left" (o la posizione in coda). */
function status(j: Job | null): string {
  if (!j) return "starting";
  if (j.state === "queued") return queueNote(j);
  return [j.stage || "starting", progressNote(j)].filter(Boolean).join(" · ") + timing(j);
}

function timing(j: Job | null): string {
  if (!j || j.elapsed_s === null || j.elapsed_s === undefined) return "";
  const left = j.remaining_s !== null && j.remaining_s !== undefined ? ` · ~${duration(j.remaining_s)} left` : "";
  return ` · ${duration(j.elapsed_s)} elapsed${left}`;
}

export default class TrainPage extends AppComponent {
  /** Stima della durata di ogni rete: dallo storico di questo dataset se c'e', altrimenti di massima. */
  private estimates(): Map<Network, { seconds: number; rough: boolean }> {
    const { networks, history, epochs, currentDataset } = this.app;
    const fitVectors = (currentDataset?.samples ?? 0) * 0.6; // ~60% della registrazione e' blocco di fit
    const out = new Map<Network, { seconds: number; rough: boolean }>();
    for (const n of networks) {
      const known = estimateSeconds(history.filter((r) => r.action === "train" && r.network === n), epochs);
      if (known) out.set(n, { seconds: known, rough: false });
      else if (fitVectors) out.set(n, { seconds: SECONDS_PER_EPOCH_100K[n] * epochs * fitVectors / 1e5, rough: true });
    }
    return out;
  }

  /** Early stopping: la rete si e' fermata prima del previsto (e quale epoca e' stata tenuta). */
  private stopNote(j: Job | null) {
    const stops = j?.early_stops ?? [];
    if (!stops.length) return null;
    const last = stops[stops.length - 1];
    return (
      <p className="subtle" role="status">
        Early stopping{stops.length > 1 ? ` (${last.stage})` : ""}: no improvement on validation after epoch {last.best_epoch},
        stopped at epoch {last.epoch}.
      </p>
    );
  }

  private get versions() {
    return this.app.features.includes("model_versions");
  }

  private train = (id: Network) => {
    const { dataset, saved, train } = this.app;
    const again = this.versions
      ? "Training again creates a new version; the current one is kept."
      : "Training again replaces it.";
    if (saved[id] && !window.confirm(`${NETWORK_LABEL[id]} is already trained on “${dataset}”. ${again} Continue?`)) return;
    train(id);
  };

  private trainAll = () => {
    const { dataset, networks, saved, trainAll, epochs } = this.app;
    if (!networks.length) {
      this.app.setError("The list of networks has not been loaded yet: check that the backend is running.");
      return;
    }
    const est = this.estimates();
    const total = [...est.values()].reduce((a, e) => a + e.seconds, 0);
    const rough = [...est.values()].some((e) => e.rough);
    const replaced = networks.filter((n) => saved[n]).map((n) => NETWORK_LABEL[n]);
    const lines = [
      `Train all ${networks.length} networks on “${dataset}” with ${epochs} epochs, one after the other.`,
      total ? `Estimated time: ${rough ? "roughly " : "about "}${duration(total)}.` : "",
      total > 3600 ? "That is long: fewer epochs (Quick or Standard) are usually enough, the best epoch on validation is kept anyway." : "",
      replaced.length ? `${replaced.join(", ")} ${this.versions ? "will get a new version (the current ones are kept)." : "will be replaced."}` : "",
      "Continue?",
    ].filter(Boolean);
    if (!window.confirm(lines.join("\n\n"))) return;
    trainAll();
  };

  render() {
    const app = this.app;
    const {
      dataset, networks, saved, history, job, running, balance, setBalance, context, setContext, calibrate, setCalibrate,
      specification, setSpecification, epochs, setEpochs, enc1, setEnc1, enc2, setEnc2, classification, batch, retrain,
    } = app;

    const stageHistory = job ? job.history.filter((h) => h.stage === job.stage) : [];
    const batchDone = batch ? batch.filter((i) => i.status === "done").length : 0;
    const batchFinished = batch ? batch.every((i) => i.status !== "pending" && i.status !== "running") : false;
    // avanzamento complessivo: reti finite + frazione della rete in corso
    const batchProgress = batch
      ? (batch.filter((i) => i.status !== "pending" && i.status !== "running").length +
          (batch.find((i) => i.status === "running")?.job?.progress ?? 0)) / batch.length
      : 0;
    const est = this.estimates();
    // tempo che manca a tutto il batch: stima del job in corso + stime delle reti in coda
    const runningItem = batch?.find((i) => i.status === "running");
    const batchLeft = batch && !batchFinished
      ? (runningItem?.job?.remaining_s ?? est.get(runningItem?.network as Network)?.seconds ?? 0)
        + batch.filter((i) => i.status === "pending").reduce((a, i) => a + (est.get(i.network)?.seconds ?? 0), 0)
      : 0;

    return (
      <>
        <PageHead title="Train"
          lead={`Train one of the five networks, or all of them together, on “${dataset}”. Training runs in the background — you can browse other pages meanwhile.`}
          actions={<button disabled={running} onClick={this.trainAll}>{running && batch ? "Training all…" : "Train all networks"}</button>} />

        {batch && (
          <>
            <Card title={batchFinished ? `Trained ${batchDone} of ${batch.length} networks` : "Training all networks"}
              hint={batchFinished ? "Saved networks are listed on the Networks page"
                : `One after the other${batchLeft ? ` · about ${duration(batchLeft)} left` : ""}`}
              actions={
                !batchFinished ? <button className="secondary" onClick={app.cancelJob}>Cancel</button>
                  : <button className="ghost" onClick={app.dismissBatch} aria-label="Dismiss">×</button>
              }>
              <div className="progress-row">
                <progress value={batchProgress} max={1} aria-label="Overall training progress" />
                <span>{Math.round(batchProgress * 100)}%</span>
              </div>
              {batchDone > 0 && (
                <p className="job-done"><a href={routeHref("networks")}>Compare the {batchDone} saved network{batchDone === 1 ? "" : "s"} →</a></p>
              )}
            </Card>
            <div className="batch-grid">
              {batch.map((item) => {
                const j = item.job;
                const active = item.status === "running";
                const e = est.get(item.network);
                const hint = active ? status(j ?? null)
                  : item.status === "pending" ? `waiting${e ? ` · ${e.rough ? "≈" : "~"}${duration(e.seconds)}` : ""}`
                  : item.status === "done" ? `saved${j?.elapsed_s ? ` · took ${duration(j.elapsed_s)}` : ""}`
                  : item.status;
                // un grafico per fase (l'autoencoder ne ha due); in corso: solo quella attuale
                const stages = new Map<string, typeof stageHistory>();
                for (const h of j?.history ?? []) stages.set(h.stage, [...(stages.get(h.stage) ?? []), h]);
                return (
                  <Card key={item.network} title={NETWORK_LABEL[item.network]} hint={hint}>
                    <div className="progress-row">
                      <progress value={item.status === "done" ? 1 : j?.progress ?? 0} max={1}
                        aria-label={`${NETWORK_LABEL[item.network]} training progress`} />
                      <span>{Math.round((item.status === "done" ? 1 : j?.progress ?? 0) * 100)}%</span>
                    </div>
                    {item.status === "pending" && <p className="subtle">Waiting for the previous networks to finish.</p>}
                    {item.status === "error" && <p className="subtle" role="alert">{item.error ?? "Training failed."}</p>}
                    {[...stages].map(([stage, points]) => (
                      <div key={stage}>
                        {stages.size > 1 && <small className="subtle">{stage}</small>}
                        <LossChart history={points} />
                      </div>
                    ))}
                    {this.stopNote(j ?? null)}
                    {item.status === "done" && (
                      <p className="job-done"><a href={routeHref("results", j?.result?.run_id)}>View results →</a></p>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )}

        {!batch && job && (
          <Card title={`${job.state === "done" ? "Trained" : "Training"} ${job.label}`}
            hint={job.state === "running" || job.state === "queued" ? status(job) : job.state === "error" ? (job.error ?? "error") : job.state}
            actions={
              running ? <button className="secondary" onClick={app.cancelJob}>Cancel</button>
                : <button className="ghost" onClick={app.dismissJob} aria-label="Dismiss">×</button>
            }>
            <div className="progress-row">
              <progress value={job.progress} max={1} aria-label="Training progress" />
              <span>{Math.round(job.progress * 100)}%</span>
            </div>
            <LossChart history={stageHistory} />
            {this.stopNote(job)}
            {job.state === "done" && (
              <p className="job-done">
                Training complete. <a href={routeHref("results", job.result?.run_id)}>View results →</a>
              </p>
            )}
          </Card>
        )}

        <Card title="Training settings" hint="Applied to the next training you start.">
          {retrain && (
            <p className="insights" role="status">
              Settings loaded from {retrain.source}.
              {(retrain.split || retrain.seq_len) && ` The next ${NETWORK_LABEL[retrain.network]} training also uses${
                retrain.split ? ` the ${retrain.split === "seizures" ? "split by seizures" : "split by time"}` : ""}${
                retrain.split && retrain.seq_len ? " and" : ""}${retrain.seq_len ? ` ${retrain.seq_len} s sequences` : ""}.`}
              {" "}<button className="ghost" onClick={app.dismissRetrain}>Dismiss</button>
            </p>
          )}
          <div className="settings-grid">
            <Toggle checked={balance} onChange={setBalance} title="Balance training set"
              hint="As many interictal as seizure samples. The test set is never balanced." />
            <Toggle checked={context} onChange={setContext} title="Temporal context"
              hint="Adds a 30 s average and the drift from the last 30 min (past only). Helps prediction; not used by the CNN." />
            <Toggle checked={calibrate} onChange={setCalibrate} title="Calibrate threshold"
              hint="Tunes the decision threshold on a held-out validation block." />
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
          {this.app.features.includes("train_defaults") && (
            <OptimizerSettings optimizer={this.app.optimizer} onChange={this.app.setOptimizer} networks={networks} />
          )}
          <p className="subtle note">
            Each training is evaluated on the test set in <b>{classification === "point" ? "Point" : "Group"}</b> mode
            (change it on the <a href={routeHref("test")}>Test page</a>).
          </p>
        </Card>

        <Card title="Networks" hint={`Trained networks are saved per dataset (${dataset}); ${this.versions ? "training again creates a new version." : "training again replaces them."}`}>
          <ul className="networks">
            {networks.map((n) => {
              const meta = saved[n];
              const ne = est.get(n);
              return (
                <li key={n}>
                  <div className="net-main">
                    <b>{NETWORK_LABEL[n]}</b>
                    <small>{NETWORK_BLURB[n]}</small>
                    {n === "autoencoder" && (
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
                    {ne ? <span className="estimate" title={ne.rough ? "Rough estimate from the dataset size" : "From earlier trainings on this dataset"}>
                      {ne.rough ? "≈" : "~"}{duration(ne.seconds)}</span> : null}
                    <button disabled={running} onClick={() => this.train(n)}>{meta ? "Retrain" : "Train"}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {networks.some((n) => saved[n]) && (
            <p className="next">
              <LinkButton page="networks">See the saved networks</LinkButton>{" "}
              <LinkButton page="test" secondary>Test them →</LinkButton>
            </p>
          )}
        </Card>
      </>
    );
  }
}
