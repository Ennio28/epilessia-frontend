import type { EvalResult, LossPoint } from "../api";
import { insight } from "../format";
import { LossChart, TimelineChart } from "./Charts";
import { MetricPanel } from "./Metrics";

export function ResultView({ result, history }: { result: EvalResult; history: LossPoint[] | null }) {
  const lastStage = history?.length ? history[history.length - 1].stage : null;
  const loss = lastStage ? history!.filter((h) => h.stage === lastStage) : [];
  const notes = [insight("Pre-ictal", result.preictal), insight("Ictal", result.ictal)].filter(Boolean);

  return (
    <>
      <div className="grid-2">
        <MetricPanel title="Pre-ictal" subtitle="Prediction: a seizure is coming" m={result.preictal} />
        <MetricPanel title="Ictal" subtitle="Detection: a seizure is happening" m={result.ictal} />
      </div>
      <p className="subtle">
        Test set: {result.n_test.toLocaleString()} points — {result.support.interictal.toLocaleString()} interictal,{" "}
        {result.support.preictal.toLocaleString()} pre-ictal, {result.support.ictal.toLocaleString()} ictal.
        {result.alarms && ` Group mode raised ${result.alarms.preictal} pre-ictal and ${result.alarms.ictal} ictal alarms.`}
      </p>
      {notes.length > 0 && <ul className="insights" role="note">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <h3>Actual vs predicted over the test set</h3>
      <TimelineChart timeline={result.timeline} />
      {loss.length > 1 && (<><h3>Training loss</h3><LossChart history={loss} /></>)}
    </>
  );
}
