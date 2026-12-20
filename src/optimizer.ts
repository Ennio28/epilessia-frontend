import type { Optimizer } from "./api";

/** Limiti accettati dal backend (`TrainRequest`): fuori da qui la richiesta verrebbe rifiutata. */
export const OPTIMIZER_LIMITS = {
  weight_decay: { min: 0, max: 1 },
  patience: { min: 0, max: 200 },
  noise: { min: 0, max: 2 },
  seed: { min: 0, max: 2 ** 31 - 1 },
} as const;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Ripulisce le impostazioni lette da localStorage (o dai campi di input): tiene solo i campi validi,
 * riportati nei limiti del backend. `{}` significa "valori consigliati dal backend".
 */
export function sanitizeOptimizer(raw: unknown): Optimizer {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Optimizer = {};
  const num = (k: keyof typeof OPTIMIZER_LIMITS) => {
    const v = r[k];
    return typeof v === "number" && Number.isFinite(v) ? clamp(v, OPTIMIZER_LIMITS[k].min, OPTIMIZER_LIMITS[k].max) : undefined;
  };
  const wd = num("weight_decay");
  if (wd !== undefined) out.weight_decay = wd;
  if (r.schedule === "none" || r.schedule === "cosine") out.schedule = r.schedule;
  const patience = num("patience");
  if (patience !== undefined) out.patience = Math.round(patience);
  const noise = num("noise");
  if (noise !== undefined) out.noise = noise;
  const seed = num("seed");
  if (seed !== undefined) out.seed = Math.round(seed);
  return out;
}

/** Testo di un campo numerico -> valore, o `undefined` se vuoto/non valido (= torna al valore consigliato). */
export function parseOptional(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const v = Number(text);
  return Number.isFinite(v) ? v : undefined;
}

/** Aggiorna un campo togliendolo se `value` e' `undefined`: l'oggetto resta minimale. */
export function withField<K extends keyof Optimizer>(o: Optimizer, key: K, value: Optimizer[K] | undefined): Optimizer {
  const next = { ...o };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return sanitizeOptimizer(next);
}

export const isCustom = (o: Optimizer) => Object.keys(o).length > 0;
