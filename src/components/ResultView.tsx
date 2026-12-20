import { Component } from "react";
import type { EvalResult, EventMetrics, LossPoint } from "../api";
import { duration, insight, perHour, trainingNote, validationNote } from "../format";
import { LossChart, TimelineChart } from "./Charts";
import { MetricPanel } from "./Metrics";

/** Come lo vedrebbe un sistema di allerta: crisi previste/rilevate e falsi allarmi per ora. */
class EventSummary extends Component<{ ev: EventMetrics }> {
  render() {
    const { ev } = this.props;
    const p = ev.preictal, i = ev.ictal;
    return (
      <>
        <h3>Per seizure <small className="inline">alarms closer than 60 s count once · {ev.interictal_hours} h interictal</small></h3>
        <div className="stats">
          <div className="stat">
            <span className="stat-value">{p.predicted}/{p.seizures}</span>
            <span className="stat-label">seizures predicted
              {p.mean_anticipation_s !== null && ` · ${duration(p.mean_anticipation_s)} ahead on average`}</span>
          </div>
          <div className="stat">
            <span className="stat-value">{i.detected}/{i.seizures}</span>
            <span className="stat-label">seizures detected
              {i.mean_latency_s !== null && ` · after ${duration(i.mean_latency_s)} on average`}</span>
          </div>
          <div className="stat">
            <span className="stat-value">{perHour(p.fa_per_hour)} / {perHour(i.fa_per_hour)}</span>
            <span className="stat-label">false alarms per hour (pre-ictal / ictal)</span>
          </div>
        </div>
      </>
    );
  }
}

export class ResultView extends Component<{ result: EvalResult; history: LossPoint[] | null }> {
  render() {
    const { result, history } = this.props;
    const lastStage = history?.length ? history[history.length - 1].stage : null;
    const loss = lastStage ? history!.filter((h) => h.stage === lastStage) : [];
    const validation = validationNote(result.validation, result);
    // gli AUC vicini al caso li segnala gia' insight(); qui si aggiungono gli avvisi del backend
    const notes = [
      insight("Pre-ictal", result.preictal), insight("Ictal", result.ictal),
      ...(result.warnings ?? []).map((w) => w.message),
      validation?.drop ? validation.text : null,
    ].filter(Boolean);
    const trained = trainingNote(result.training);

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
        {(trained || (validation && !validation.drop)) && (
          <p className="subtle">{[trained, validation && !validation.drop ? validation.text : null].filter(Boolean).join(" ")}</p>
        )}
        {notes.length > 0 && <ul className="insights" role="note">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {result.events && <EventSummary ev={result.events} />}
        <h3>Actual vs predicted over the test set</h3>
        <TimelineChart timeline={result.timeline} />
        {loss.length > 1 && (<><h3>Training loss</h3><LossChart history={loss} /></>)}
      </>
    );
  }
}
