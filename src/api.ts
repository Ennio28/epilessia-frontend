export type Network = "multilayer" | "delays" | "cnn" | "lstm" | "autoencoder";
export type Specification = "prediction" | "detection" | "none";
export type Classification = "point" | "group";

export interface DatasetInfo {
  id: string;
  name: string;
  source: "synthetic" | "file" | "combined";
  /** Solo per il dataset combinato `all`: i pazienti inclusi. */
  patients?: string[];
  samples?: number;
  seizures?: number;
  hours?: number;
  class_counts?: Record<ClassName, number>;
  error?: string;
}

export type ClassName = "interictal" | "preictal" | "ictal";

export interface ClassMetrics {
  tp: number;
  tn: number;
  fp: number;
  fn: number;
  sensitivity: number | null;
  specificity: number | null;
  auc?: number | null;
}

export interface Timeline {
  bins: number;
  points_per_bin: number;
  unit: "second" | "window";
  true: number[];
  pred: number[];
}

export interface EventMetrics {
  interictal_hours: number;
  preictal: { seizures: number; predicted: number; sensitivity: number | null; false_alarms: number;
    fa_per_hour: number | null; mean_anticipation_s: number | null };
  ictal: { seizures: number; detected: number; sensitivity: number | null; false_alarms: number;
    fa_per_hour: number | null; mean_latency_s: number | null };
}

export interface EvalResult {
  preictal: ClassMetrics;
  ictal: ClassMetrics;
  interictal: ClassMetrics;
  n_test: number;
  support: Record<string, number>;
  group: boolean;
  alarms?: { preictal: number; ictal: number };
  /** Metriche per crisi (assenti nei risultati salvati prima di questa versione). */
  events?: EventMetrics;
  timeline: Timeline;
  run_id: number | null;
  meta: { trained_at: string; epochs: number; balance: boolean; specification: string; context?: unknown[]; calibrated?: boolean };
  /** Avvisi per leggere il risultato (backend recenti): `code` e' stabile, `message` e' in italiano. */
  warnings?: { code: string; message: string }[];
  /** Solo training: come e' andato (epoca della rete tenuta, early stopping). */
  training?: TrainingSummary;
  /** Solo training: AUC sul blocco di validazione, da confrontare con quelli del test. */
  validation?: { n: number; preictal_auc: number | null; ictal_auc: number | null };
  /** Solo test di una rete su un dataset diverso da quello di training: usa l'intera registrazione. */
  cross_dataset?: { model_dataset: string; test_dataset: string; scope: "full_recording" };
}

export interface TrainingSummary {
  stage: string;
  epochs_requested: number;
  epochs_run: number;
  best_epoch: number | null;
  early_stopped: boolean;
}

export type LossPoint = { stage: string; epoch: number; train_loss: number; val_loss: number | null };

/** Riga dell'elenco storico (senza i JSON pesanti). */
export interface RunSummary {
  id: number;
  created_at: string;
  action: "train" | "test";
  dataset: string;
  network: Network;
  balance: boolean;
  specification: Specification;
  classification: Classification;
  epochs: number | null;
  duration_s: number | null;
  pre_sensitivity: number | null;
  pre_specificity: number | null;
  ict_sensitivity: number | null;
  ict_specificity: number | null;
  pre_auc: number | null;
  ict_auc: number | null;
  /** Solo test su un altro dataset: dove la rete era stata addestrata (assente/null = lo stesso dataset). */
  model_dataset?: string | null;
}

export interface RunDetail extends RunSummary {
  result: EvalResult;
  history: LossPoint[] | null;
}

export interface Job {
  id: string;
  label: string;
  state: "queued" | "running" | "done" | "error" | "cancelled";
  progress: number;
  stage: string;
  /** Descrivono il job in elenco (backend recenti). */
  network?: Network;
  dataset?: string;
  /** Epoca corrente e totale dello stage in corso, ultime loss, posizione in coda (1 = il prossimo). */
  epoch?: number;
  epochs?: number;
  train_loss?: number | null;
  val_loss?: number | null;
  queue_position?: number;
  /** Stage fermati prima del previsto e epoca della rete tenuta, per stage. */
  early_stops?: { stage: string; epoch: number; best_epoch: number }[];
  best?: Record<string, { epoch: number; val_loss: number }>;
  /** Secondi dall'avvio (null finche' e' in coda) e stima di quelli che mancano (null all'inizio). */
  elapsed_s?: number | null;
  remaining_s?: number | null;
  history: LossPoint[];
  result: EvalResult | null;
  error: string | null;
}

/** Riassunto di un'esecuzione allegato a una rete salvata. */
export interface RunBrief {
  id: number;
  created_at: string;
  duration_s: number | null;
  classification: Classification;
  preictal: ClassMetrics;
  ictal: ClassMetrics;
  events?: EventMetrics | null;
  n_test?: number;
  /** Campioni per classe del test set (assente nei backend piu' vecchi). */
  support?: Record<string, number>;
}

export type LayerKind = "input" | "dense" | "recurrent" | "lstm" | "conv" | "pool" | "flatten" | "encoder" | "output";

/** Un layer della rete, come lo descrive il backend (o come lo ricostruisce `diagram.ts`). */
export interface LayerSpec {
  kind: LayerKind;
  label: string;
  units: number;
  shape?: number[];
  activation?: string;
  params?: number;
  delays?: number[];
  steps?: number;
  /** Parametri del decoder dell'autoencoder: contano nel totale ma non si disegnano. */
  decoderParams?: number;
}

/** Una rete salvata con le sue caratteristiche (GET /api/saved). */
export interface SavedNetwork {
  dataset: string;
  network: Network;
  architecture: string;
  parameters: number;
  inputs: number;
  base_features: number;
  file_kb: number;
  legacy: boolean;
  /** Solo backend con versioni: identificatore, se e' la corrente, etichetta e note libere. */
  version?: string;
  current?: boolean;
  label?: string | null;
  notes?: string | null;
  layers?: LayerSpec[];
  meta: EvalResult["meta"] & {
    enc1?: number; enc2?: number; split?: "seizures" | "time"; seq_len?: number;
    decision?: { rule: "thresholds" | "argmax"; thresholds?: { preictal: number; ictal: number };
      smooth_s?: { preictal: number; ictal: number } };
  };
  train_run: RunBrief | null;
  test_run: RunBrief | null;
}

export interface TrainParams extends Optimizer {
  dataset: string;
  network: Network;
  balance: boolean;
  specification: Specification;
  classification: Classification;
  epochs: number;
  enc1: number;
  enc2: number;
  context: boolean;
  calibrate: boolean;
  /** Override per un solo training (il backend li accetta gia'). */
  split?: "seizures" | "time";
  seq_len?: number;
}

/** Valori consigliati dal backend per una rete (il seed non ha un valore consigliato: e' casuale). */
export type RecommendedOptimizer = Required<Omit<Optimizer, "seed">>;

/** Impostazioni di ottimizzazione scelte dall'utente: quelle assenti le decide il backend (valori consigliati). */
export interface Optimizer {
  weight_decay?: number;
  schedule?: "none" | "cosine";
  /** Epoche senza miglioramenti in validazione dopo cui il training si ferma (0 = mai). */
  patience?: number;
  /** Rumore gaussiano sugli input di training, in deviazioni standard. */
  noise?: number;
  seed?: number;
}

/** GET /api/health: `features` elenca le capacita' opzionali ("model_versions", "layers"). */
export interface Health {
  ok: boolean;
  networks: unknown;
  features?: string[];
}

/** Errore HTTP con il codice di stato (serve a riconoscere un 404 su una versione sparita). */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* risposta non JSON */
    }
    throw new ApiError(detail, res.status);
  }
  return res.json();
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const patch = (body: unknown): RequestInit => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  datasets: () => request<DatasetInfo[]>("/datasets"),
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<DatasetInfo>("/datasets", { method: "POST", body: form });
  },
  models: (dataset: string) =>
    request<Record<Network, EvalResult["meta"] | null>>(`/models?dataset=${encodeURIComponent(dataset)}`),
  health: () => request<Health>("/health"),
  saved: (dataset?: string, opts: { versions?: "all" } = {}) => {
    const q = [
      dataset ? `dataset=${encodeURIComponent(dataset)}` : "",
      opts.versions ? `versions=${opts.versions}` : "",
    ].filter(Boolean).join("&");
    return request<SavedNetwork[]>(`/saved${q ? `?${q}` : ""}`);
  },
  updateVersion: (dataset: string, network: Network, version: string, body: { label?: string | null; notes?: string | null }) =>
    request<SavedNetwork>(`/models/${encodeURIComponent(dataset)}/${network}/${encodeURIComponent(version)}`, patch(body)),
  deleteVersion: (dataset: string, network: Network, version: string) =>
    request<{ deleted: string }>(`/models/${encodeURIComponent(dataset)}/${network}/${encodeURIComponent(version)}`, { method: "DELETE" }),
  deleteModel: (dataset: string, network: Network) =>
    request<{ deleted: string }>(`/models/${encodeURIComponent(dataset)}/${network}`, { method: "DELETE" }),
  train: (p: TrainParams) => request<Job>("/train", post(p)),
  test: (p: { dataset: string; network: Network; balance: boolean; classification: Classification; version?: string;
    /** Dataset di training della rete, se `dataset` e' un altro. */ model_dataset?: string }) =>
    request<EvalResult>("/test", post(p)),
  job: (id: string) => request<Job>(`/jobs/${id}`),
  /** Job in coda o in corso (senza curva di loss): serve a riprendere l'avanzamento dopo un ricaricamento. */
  activeJobs: () => request<Omit<Job, "history" | "result">[]>("/jobs?active=true"),
  /** Impostazioni di ottimizzazione consigliate per ogni rete. */
  trainDefaults: () => request<Record<Network, RecommendedOptimizer>>("/train/defaults"),
  cancel: (id: string) => request<Job>(`/jobs/${id}/cancel`, { method: "POST" }),
  runs: (dataset?: string) =>
    request<RunSummary[]>(`/runs?limit=100${dataset ? `&dataset=${encodeURIComponent(dataset)}` : ""}`),
  run: (id: number) => request<RunDetail>(`/runs/${id}`),
  deleteRun: (id: number) => request<{ deleted: number }>(`/runs/${id}`, { method: "DELETE" }),
  clearRuns: (dataset?: string) =>
    request<{ deleted: number }>(`/runs${dataset ? `?dataset=${encodeURIComponent(dataset)}` : ""}`, {
      method: "DELETE",
    }),
};
