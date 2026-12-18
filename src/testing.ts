import type { ClassMetrics, Network, RunBrief, SavedNetwork } from "./api";

/** Costruttori di dati finti per i test (non fa parte dell'app). */
export function metrics(auc: number | null): ClassMetrics {
  return { tp: 1, tn: 1, fp: 0, fn: 0, sensitivity: 1, specificity: 1, auc };
}

export function brief(over: Partial<RunBrief> & { preAuc?: number | null; ictAuc?: number | null } = {}): RunBrief {
  const { preAuc = 0.8, ictAuc = 0.9, ...rest } = over;
  return {
    id: 1, created_at: "2026-01-01T00:00:00+00:00", duration_s: 10, classification: "point",
    preictal: metrics(preAuc), ictal: metrics(ictAuc), ...rest,
  };
}

export function net(network: Network, over: Partial<SavedNetwork> = {}): SavedNetwork {
  return {
    dataset: "synthetic", network, architecture: "", parameters: 0, inputs: 29, base_features: 29, file_kb: 1,
    legacy: false,
    meta: { trained_at: "2026-01-01T00:00:00+00:00", epochs: 50, balance: false, specification: "prediction", calibrated: true },
    train_run: brief(), test_run: null,
    ...over,
  };
}
