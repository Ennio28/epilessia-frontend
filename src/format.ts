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
