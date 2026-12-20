import type { Network, RunSummary } from "./api";

/** Una riga del confronto: la rete (addestrata su `modelDataset`) provata su `dataset`. */
export interface CrossRow {
  network: Network;
  dataset: string;
  /** true = test sul dataset di training (blocco di test tenuto da parte); false = intera registrazione di un altro dataset. */
  own: boolean;
  run: RunSummary;
  /** Differenza con la riga `own` della stessa rete (null se manca una delle due o l'AUC). */
  dPreAuc: number | null;
  dIctAuc: number | null;
}

const diff = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || b === null || b === undefined ? null : a - b;

/**
 * Ultimo test di ogni rete addestrata su `modelDataset`, per ogni dataset su cui e' stata provata
 * (compreso il proprio). `runs` e' lo storico di tutti i dataset, dal piu' recente.
 * Le righe di una rete hanno prima il proprio dataset, poi gli altri in ordine alfabetico.
 */
export function crossComparison(runs: RunSummary[], modelDataset: string): Map<Network, CrossRow[]> {
  const latest = new Map<string, RunSummary>(); // "rete|dataset" -> test piu' recente (il primo che si incontra)
  for (const r of runs) {
    if (r.action !== "test") continue;
    const own = r.dataset === modelDataset && !r.model_dataset;
    if (!own && r.model_dataset !== modelDataset) continue;
    const key = `${r.network}|${r.dataset}`;
    if (!latest.has(key)) latest.set(key, r);
  }
  const out = new Map<Network, CrossRow[]>();
  for (const run of latest.values()) {
    const rows = out.get(run.network) ?? [];
    rows.push({ network: run.network, dataset: run.dataset, own: run.dataset === modelDataset, run, dPreAuc: null, dIctAuc: null });
    out.set(run.network, rows);
  }
  for (const [network, rows] of out) {
    rows.sort((a, b) => Number(b.own) - Number(a.own) || a.dataset.localeCompare(b.dataset));
    const own = rows.find((r) => r.own);
    if (own) {
      for (const r of rows) {
        if (r.own) continue;
        r.dPreAuc = diff(r.run.pre_auc, own.run.pre_auc);
        r.dIctAuc = diff(r.run.ict_auc, own.run.ict_auc);
      }
    }
    // solo il test sul proprio dataset: non c'e' nulla da confrontare
    if (rows.every((r) => r.own)) out.delete(network);
  }
  return out;
}

/**
 * Dataset su cui si puo' provare una rete addestrata su `modelDataset`: tutti gli altri tranne quelli illeggibili e il
 * combinato (e' gia' normalizzato per paziente: il backend lo rifiuta per le reti di un singolo dataset).
 */
export function testTargets(datasets: { id: string; source: string; error?: string }[], modelDataset: string): string[] {
  return datasets.filter((d) => d.id !== modelDataset && !d.error && d.source !== "combined").map((d) => d.id);
}
