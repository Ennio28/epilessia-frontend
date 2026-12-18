import { LossChart } from "../components/Charts";
import { Card, LinkButton, PageHead, Toggle } from "../components/ui";
import { NETWORK_LABEL, duration, estimateSeconds } from "../format";
import { routeHref } from "../router";
import { NETWORKS, useApp, when } from "../state";

export default function TrainPage() {
  const app = useApp();
  const {
    dataset, saved, history, job, running, balance, setBalance, context, setContext, calibrate, setCalibrate,
    specification, setSpecification, epochs, setEpochs, enc1, setEnc1, enc2, setEnc2, classification,
  } = app;

  const stageHistory = job ? job.history.filter((h) => h.stage === job.stage) : [];

  const train = (id: (typeof NETWORKS)[number]["id"]) => {
    if (saved[id] && !window.confirm(
      `${NETWORK_LABEL[id]} is already trained on “${dataset}”. Training again replaces it. Continue?`)) return;
    app.train(id);
  };

  return (
    <>
      <PageHead title="Train"
        lead={`Train one of the five networks on “${dataset}”. Training runs in the background — you can browse other pages meanwhile.`} />

      {job && (
        <Card title={`${job.state === "done" ? "Trained" : "Training"} ${job.label}`}
          hint={job.state === "running" && job.stage ? job.stage : job.state}
          actions={
            running ? <button className="secondary" onClick={app.cancelJob}>Cancel</button>
              : <button className="ghost" onClick={app.dismissJob} aria-label="Dismiss">×</button>
          }>
          <div className="progress-row">
            <progress value={job.progress} max={1} aria-label="Training progress" />
            <span>{Math.round(job.progress * 100)}%</span>
          </div>
          <LossChart history={stageHistory} />
          {job.state === "done" && (
            <p className="job-done">
              Training complete. <a href={routeHref("results", job.result?.run_id)}>View results →</a>
            </p>
          )}
        </Card>
      )}

      <Card title="Training settings" hint="Applied to the next training you start.">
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
        <p className="subtle note">
          Each training is evaluated on the test set in <b>{classification === "point" ? "Point" : "Group"}</b> mode
          (change it on the <a href={routeHref("test")}>Test page</a>).
        </p>
      </Card>

      <Card title="Networks" hint={`Trained networks are saved per dataset (${dataset}); training again replaces them.`}>
        <ul className="networks">
          {NETWORKS.map((n) => {
            const meta = saved[n.id];
            const est = estimateSeconds(
              history.filter((r) => r.action === "train" && r.network === n.id), epochs);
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
                  {est ? <span className="estimate">~{duration(est)}</span> : null}
                  <button disabled={running} onClick={() => train(n.id)}>{meta ? "Retrain" : "Train"}</button>
                </div>
              </li>
            );
          })}
        </ul>
        {NETWORKS.some((n) => saved[n.id]) && (
          <p className="next"><LinkButton page="test">Test the trained networks →</LinkButton></p>
        )}
      </Card>
    </>
  );
}
