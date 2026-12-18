import type { Network, RunBrief, SavedNetwork } from "./api";
import { NETWORK_LABEL } from "./format";

/** Le cinque reti, nell'ordine in cui si mostrano i filtri. */
export const ALL_NETWORKS: readonly Network[] = ["multilayer", "delays", "cnn", "lstm", "autoencoder"];

/** Coppia dataset/rete: la rete "corrente" di quella coppia ha piu' versioni nel tempo. */
export const pairKey = (n: SavedNetwork) => `${n.dataset}/${n.network}`;

/** Chiave unica di una versione; senza `version` (backend vecchio) la coppia ha una sola voce e basta la data. */
export const versionKey = (n: SavedNetwork) => `${pairKey(n)}/${n.version ?? n.meta.trained_at}`;

/** Risultato con cui descrivere la rete: quello registrato al training (stesso split e stessa regola). */
export function resultOf(n: SavedNetwork): RunBrief | null {
  return n.train_run ?? n.test_run;
}

// ------------------------------------------------------------------ filtri
export type DatasetScope = "current" | "all" | "id";

export interface NetworksFilters {
  /** `current` = dataset selezionato nell'app, `all` = tutti, `id` = quello in `datasetId`. */
  scope: DatasetScope;
  datasetId: string;
  networks: Network[];
  /** Giorni locali "AAAA-MM-GG" (estremi inclusi) o "" se libero. */
  from: string;
  to: string;
  /** AUC minima di pre-ictale e ictale (null = nessun limite). */
  minPreAuc: number | null;
  minIctAuc: number | null;
  hideLegacy: boolean;
  hideNoResults: boolean;
}

export const DEFAULT_FILTERS: NetworksFilters = {
  scope: "current", datasetId: "", networks: [...ALL_NETWORKS], from: "", to: "",
  minPreAuc: null, minIctAuc: null, hideLegacy: false, hideNoResults: false,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Filtri letti da localStorage: ogni campo non valido torna al valore di default. */
export function sanitizeNetworksFilters(raw: unknown): NetworksFilters {
  const d = DEFAULT_FILTERS;
  if (!isRecord(raw)) return { ...d, networks: [...d.networks] };
  const scope = raw.scope === "current" || raw.scope === "all" || raw.scope === "id" ? raw.scope : d.scope;
  const datasetId = typeof raw.datasetId === "string" ? raw.datasetId : d.datasetId;
  const networks = Array.isArray(raw.networks)
    ? ALL_NETWORKS.filter((n) => (raw.networks as unknown[]).includes(n))
    : [...d.networks];
  const day = (v: unknown) => (typeof v === "string" && DAY.test(v) && !Number.isNaN(dayStartMs(v)) ? v : "");
  const auc01 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null);
  const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  return {
    scope: scope === "id" && !datasetId ? "current" : scope,
    datasetId, networks,
    from: day(raw.from), to: day(raw.to),
    minPreAuc: auc01(raw.minPreAuc), minIctAuc: auc01(raw.minIctAuc),
    hideLegacy: flag(raw.hideLegacy, d.hideLegacy), hideNoResults: flag(raw.hideNoResults, d.hideNoResults),
  };
}

/** Mezzanotte locale del giorno "AAAA-MM-GG" in ms (NaN se non valido). */
export function dayStartMs(day: string): number {
  const m = DAY.test(day) ? day.split("-").map(Number) : null;
  if (!m) return NaN;
  const d = new Date(m[0], m[1] - 1, m[2]);
  // new Date(2026, 1, 31) scivolerebbe a marzo: si rifiuta
  return d.getFullYear() === m[0] && d.getMonth() === m[1] - 1 && d.getDate() === m[2] ? d.getTime() : NaN;
}

/** Ultimo millisecondo del giorno locale (estremo superiore inclusivo). */
export function dayEndMs(day: string): number {
  const start = dayStartMs(day);
  if (Number.isNaN(start)) return NaN;
  const d = new Date(start);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;
}

/** Istante di un ISO UTC; senza fuso nel testo lo si considera UTC (altrimenti JS lo leggerebbe come ora locale). */
export function utcMs(iso: string): number {
  return Date.parse(/(?:z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`);
}

/** `iso` (UTC) cade tra `fromMs` e `toMs`, estremi inclusi? `null` = nessun limite da quel lato. */
export function inDateRange(iso: string, fromMs: number | null, toMs: number | null): boolean {
  const t = utcMs(iso);
  if (Number.isNaN(t)) return fromMs === null && toMs === null;
  return (fromMs === null || t >= fromMs) && (toMs === null || t <= toMs);
}

const limit = (ms: number) => (Number.isNaN(ms) ? null : ms);

export function filterNetworks(items: SavedNetwork[], f: NetworksFilters, currentDataset: string): SavedNetwork[] {
  const ds = f.scope === "all" ? null : f.scope === "current" ? currentDataset : f.datasetId;
  const from = f.from ? limit(dayStartMs(f.from)) : null;
  const to = f.to ? limit(dayEndMs(f.to)) : null;
  return items.filter((n) => {
    if (ds !== null && n.dataset !== ds) return false;
    if (!f.networks.includes(n.network)) return false;
    if (!inDateRange(n.meta.trained_at, from, to)) return false;
    const res = resultOf(n);
    if (f.hideNoResults && !res) return false;
    if (f.hideLegacy && n.legacy) return false;
    // con un minimo impostato, una AUC non disponibile non lo soddisfa
    if (f.minPreAuc !== null && !((res?.preictal.auc ?? -1) >= f.minPreAuc)) return false;
    if (f.minIctAuc !== null && !((res?.ictal.auc ?? -1) >= f.minIctAuc)) return false;
    return true;
  });
}

/** True se almeno un filtro e' diverso dal default (per mostrare "Reset filters"). */
export function filtersActive(f: NetworksFilters): boolean {
  const d = DEFAULT_FILTERS;
  return f.scope !== d.scope || f.networks.length !== d.networks.length || f.from !== "" || f.to !== ""
    || f.minPreAuc !== null || f.minIctAuc !== null || f.hideLegacy || f.hideNoResults;
}

// ------------------------------------------------------------------ ordinamento
export type SortKey =
  | "network" | "dataset" | "trained" | "epochs" | "params" | "preAuc" | "predicted" | "preFa"
  | "ictAuc" | "detected" | "ictFa" | "time";
export interface Sort { key: SortKey; dir: "asc" | "desc" }

/** Valore su cui ordinare una riga; null = non disponibile (va sempre in fondo). */
export function sortValue(n: SavedNetwork, key: SortKey): number | string | null {
  const res = resultOf(n);
  const ev = res?.events;
  switch (key) {
    case "network": return n.network;
    case "dataset": return n.dataset;
    case "trained": return Number.isNaN(utcMs(n.meta.trained_at)) ? null : utcMs(n.meta.trained_at);
    case "epochs": return n.meta.epochs ?? null;
    case "params": return n.parameters;
    case "preAuc": return res?.preictal.auc ?? null;
    case "ictAuc": return res?.ictal.auc ?? null;
    case "preFa": return ev?.preictal.fa_per_hour ?? null;
    case "ictFa": return ev?.ictal.fa_per_hour ?? null;
    case "predicted": return ev && ev.preictal.seizures > 0 ? ev.preictal.predicted / ev.preictal.seizures : null;
    case "detected": return ev && ev.ictal.seizures > 0 ? ev.ictal.detected / ev.ictal.seizures : null;
    case "time": return n.train_run?.duration_s ?? null;
  }
}

/** Copia ordinata: i null restano in fondo in entrambe le direzioni, a parita' vale l'ordine di partenza. */
export function sortNetworks(items: SavedNetwork[], { key, dir }: Sort): SavedNetwork[] {
  const sign = dir === "asc" ? 1 : -1;
  return items
    .map((n, i) => ({ n, i, v: sortValue(n, key) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      const c = typeof a.v === "string" || typeof b.v === "string" ? String(a.v).localeCompare(String(b.v)) : a.v - b.v;
      return c !== 0 ? sign * c : a.i - b.i;
    })
    .map((x) => x.n);
}

// ------------------------------------------------------------------ differenze tra versioni
export interface VersionDelta {
  /** Versione precedente (cronologica) della stessa coppia dataset/rete. */
  previous: SavedNetwork;
  /** False se split, classificazione o pipeline differiscono: i numeri non sono confrontabili. */
  comparable: boolean;
  reasons: string[];
  preAuc: number | null;
  ictAuc: number | null;
  preFa: number | null;
  ictFa: number | null;
}

const minus = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || b === null || b === undefined ? null : a - b;

/** Motivi per cui i risultati di due reti non sono confrontabili (lista vuota se lo sono). */
export function incomparableReasons(a: SavedNetwork, b: SavedNetwork): string[] {
  const reasons: string[] = [];
  if (a.dataset !== b.dataset) reasons.push("different datasets");
  const sa = a.meta.split ?? "unknown", sb = b.meta.split ?? "unknown";
  if (sa !== sb) reasons.push(`different split (${sa} vs ${sb})`);
  const ca = resultOf(a)?.classification, cb = resultOf(b)?.classification;
  if (ca && cb && ca !== cb) reasons.push(`different classification (${ca} vs ${cb})`);
  if (a.legacy !== b.legacy) reasons.push("legacy and current preprocessing");
  return reasons;
}

/**
 * Differenza di ogni versione rispetto alla precedente della stessa coppia. Va calcolata sulla lista completa,
 * non su quella filtrata, altrimenti il "precedente" dipenderebbe dai filtri. Chiave = `versionKey`.
 */
export function versionDeltas(allItems: SavedNetwork[]): Map<string, VersionDelta> {
  const groups = new Map<string, { n: SavedNetwork; i: number }[]>();
  allItems.forEach((n, i) => {
    const g = groups.get(pairKey(n)) ?? [];
    g.push({ n, i });
    groups.set(pairKey(n), g);
  });
  const out = new Map<string, VersionDelta>();
  for (const g of groups.values()) {
    g.sort((a, b) => (utcMs(a.n.meta.trained_at) - utcMs(b.n.meta.trained_at)) || a.i - b.i);
    for (let k = 1; k < g.length; k++) {
      const cur = g[k].n, prev = g[k - 1].n;
      const rc = resultOf(cur), rp = resultOf(prev);
      const reasons = incomparableReasons(cur, prev);
      out.set(versionKey(cur), {
        previous: prev, comparable: reasons.length === 0, reasons,
        preAuc: minus(rc?.preictal.auc, rp?.preictal.auc),
        ictAuc: minus(rc?.ictal.auc, rp?.ictal.auc),
        preFa: minus(rc?.events?.preictal.fa_per_hour, rp?.events?.preictal.fa_per_hour),
        ictFa: minus(rc?.events?.ictal.fa_per_hour, rp?.events?.ictal.fa_per_hour),
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------ confronto impostazioni
export interface SettingDiff { label: string; a: string; b: string; differs: boolean }

const yesNo = (v: boolean | undefined) => (v === undefined ? null : v ? "yes" : "no");

/** Impostazioni di una rete come coppie etichetta/testo; null = non applicabile a quella rete. */
function settingsOf(n: SavedNetwork): [string, string | null][] {
  const m = n.meta;
  const res = resultOf(n);
  const d = m.decision;
  const isAe = n.network === "autoencoder";
  return [
    ["Epochs", m.epochs === undefined ? null : String(m.epochs)],
    ["Balanced", yesNo(m.balance)],
    ["Specification", n.network === "multilayer" || n.network === "delays" ? (m.specification ?? null) : null],
    ["Classification", res?.classification ?? null],
    ["Split", m.split ?? null],
    ["Temporal context", n.network === "cnn" ? null : yesNo(Boolean(m.context && m.context.length))],
    ["Calibrated", yesNo(m.calibrated)],
    ["Sequence length", n.network === "lstm" && m.seq_len !== undefined ? `${m.seq_len} s` : null],
    ["Encoders", isAe && m.enc1 !== undefined && m.enc2 !== undefined ? `${m.enc1} → ${m.enc2}` : null],
    ["Decision", d ? (d.rule === "thresholds" && d.thresholds ? `thresholds ${d.thresholds.preictal.toFixed(2)} / ${d.thresholds.ictal.toFixed(2)}` : d.rule) : null],
    ["Inputs", String(n.inputs)],
    ["Parameters", n.parameters.toLocaleString("en-US")],
    ["Preprocessing", n.legacy ? "legacy" : "current"],
  ];
}

/** Impostazioni delle due reti affiancate; le righe non applicabili a nessuna delle due si omettono. */
export function diffSettings(a: SavedNetwork, b: SavedNetwork): SettingDiff[] {
  const sa = settingsOf(a), sb = settingsOf(b);
  const rows: SettingDiff[] = [
    { label: "Dataset", a: a.dataset, b: b.dataset, differs: a.dataset !== b.dataset },
    { label: "Network", a: NETWORK_LABEL[a.network], b: NETWORK_LABEL[b.network], differs: a.network !== b.network },
  ];
  sa.forEach(([label, va], i) => {
    const vb = sb[i][1];
    if (va === null && vb === null) return;
    rows.push({ label, a: va ?? "–", b: vb ?? "–", differs: va !== vb });
  });
  return rows;
}
