import type { Network, Timeline } from "./api";

export const NETWORK_LABEL: Record<Network, string> = {
  multilayer: "Multilayer",
  delays: "Multilayer with Delays",
  cnn: "CNN",
  lstm: "LSTM",
  autoencoder: "Autoencoder / Softmax",
};

/** 0.8751 -> "87.5%"; null (denominatore 0) -> "n/a". */
export function pct(v: number | null | undefined, digits = 1): string {
  return v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(digits)}%`;
}

/** Secondi -> "1h 05m", "4m 12s", "8s". */
export function duration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–";
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
}

/** Istante (in secondi dall'inizio del test set) di una cella della timeline. */
export function clock(totalSeconds: number): string {
  const s = Math.floor(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

export function timelinePosition(t: Timeline, bin: number): string {
  const start = bin * t.points_per_bin;
  return t.unit === "second" ? clock(start) : `window ${start + 1}`;
}

/** Tick "tondi" (1, 2, 5 × 10^k) per un asse da min a max. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) {
    out.push(Number(v.toPrecision(12)));
  }
  return out;
}

/** Run-length della timeline: [classe, inizio, lunghezza] per disegnare rettangoli uniti. */
export function runs(values: number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  values.forEach((v, i) => {
    const last = out[out.length - 1];
    if (last && last[0] === v) last[2] += 1;
    else out.push([v, i, 1]);
  });
  return out;
}

/** Messaggio in linguaggio semplice sul risultato di una classe, o null se va tutto bene. */
export function insight(
  name: string,
  m: { sensitivity: number | null; specificity: number | null; auc?: number | null },
): string | null {
  if (m.auc !== null && m.auc !== undefined && m.auc < 0.55) {
    return `${name}: AUC ${m.auc.toFixed(2)} is near or below chance (0.5). The network cannot separate this class on the test period, whatever the threshold.`;
  }
  if (m.sensitivity === 0) return `${name}: no event was detected. Try Calibrate threshold, Balance, or more epochs.`;
  if (m.specificity !== null && m.specificity < 0.5) return `${name}: more than half of the normal points are flagged (false alarms).`;
  return null;
}

/** Stima della durata di un training dai run precedenti (secondi per epoca). */
export function estimateSeconds(
  runs: { duration_s: number | null; epochs: number | null }[],
  epochs: number,
): number | null {
  const done = runs.filter((r) => r.duration_s && r.epochs);
  if (!done.length) return null;
  const perEpoch = done.reduce((a, r) => a + r.duration_s! / r.epochs!, 0) / done.length;
  return perEpoch * epochs;
}

/** Falsi allarmi per ora: un decimale sotto 10, intero sopra; null -> "–". */
export function perHour(v: number | null | undefined): string {
  return v === null || v === undefined ? "–" : v < 10 ? v.toFixed(1) : Math.round(v).toString();
}

/** AUC con due decimali; null -> "–". */
export function auc(v: number | null | undefined): string {
  return v === null || v === undefined ? "–" : v.toFixed(2);
}

/** Differenza con segno esplicito: +0.03, −0.12 (meno tipografico); zero (anche dopo l'arrotondamento) senza segno. */
export function signedDelta(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const text = Math.abs(v).toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return `${v > 0 ? "+" : "−"}${text}`;
}

export type DeltaTone = "better" | "worse" | "same" | "none";

/** Giudizio su una differenza: `lowerIsBetter` per le metriche da minimizzare (falsi allarmi); `epsilon` = soglia sotto cui e' "same". */
export function deltaTone(delta: number | null | undefined, lowerIsBetter = false, epsilon = 0): DeltaTone {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return "none";
  if (Math.abs(delta) <= epsilon) return "same";
  return (delta < 0) === lowerIsBetter ? "better" : "worse";
}

/** Epoca e validation loss di un job in corso: "epoch 12/50 · val loss 0.139" (vuoto prima della prima epoca). */
export function progressNote(j: { epoch?: number; epochs?: number; val_loss?: number | null }): string {
  const parts: string[] = [];
  if (j.epoch && j.epochs) parts.push(`epoch ${j.epoch}/${j.epochs}`);
  if (j.val_loss !== null && j.val_loss !== undefined) parts.push(`val loss ${j.val_loss.toFixed(3)}`);
  return parts.join(" · ");
}

/** Stato di un job in coda: la posizione, o niente se sta girando. */
export function queueNote(j: { state: string; queue_position?: number }): string {
  if (j.state !== "queued") return "";
  return j.queue_position && j.queue_position > 1 ? `waiting in the queue (position ${j.queue_position})` : "waiting for the previous training to finish";
}

/** Come e' andato un training: epoca tenuta e early stopping, con un suggerimento se serve. Null senza dati. */
export function trainingNote(t: { epochs_requested: number; epochs_run: number; best_epoch: number | null; early_stopped: boolean } | undefined): string | null {
  if (!t || t.best_epoch === null) return null;
  const kept = `Kept epoch ${t.best_epoch} (best on validation)`;
  if (t.early_stopped) return `Stopped early after ${t.epochs_run} of ${t.epochs_requested} epochs. ${kept}.`;
  if (t.best_epoch >= t.epochs_run && t.epochs_run > 1) return `${kept}: it was still improving at the end, so more epochs may help.`;
  if (t.best_epoch <= t.epochs_run / 4 && t.epochs_run >= 8) {
    return `${kept} of ${t.epochs_run}: the network overfits early, so fewer epochs or early stopping are enough.`;
  }
  return `${kept} of ${t.epochs_run}.`;
}

/** AUC di validazione contro quelli del test: un calo grande indica che la rete ha memorizzato le crisi di training. */
export function validationNote(
  v: { preictal_auc: number | null; ictal_auc: number | null } | undefined,
  test: { preictal: { auc?: number | null }; ictal: { auc?: number | null } },
): { text: string; drop: boolean } | null {
  if (!v || (v.preictal_auc === null && v.ictal_auc === null)) return null;
  const pair = (a: number | null | undefined, b: number | null | undefined) => `${auc(a)} → ${auc(b)}`;
  const gap = (a: number | null, b: number | null | undefined) => (a !== null && b !== null && b !== undefined ? a - b : 0);
  const drop = Math.max(gap(v.preictal_auc, test.preictal.auc), gap(v.ictal_auc, test.ictal.auc)) > 0.15;
  return {
    text: `AUC validation → test: pre-ictal ${pair(v.preictal_auc, test.preictal.auc)}, ictal ${pair(v.ictal_auc, test.ictal.auc)}.`
      + (drop ? " A large drop means the network memorised the training seizures." : ""),
    drop,
  };
}
