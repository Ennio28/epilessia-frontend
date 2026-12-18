import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import {
  api,
  type Classification,
  type DatasetInfo,
  type EvalResult,
  type Job,
  type LossPoint,
  type Network,
  type RunSummary,
  type Specification,
} from "./api";
import { NETWORK_LABEL } from "./format";

/** Descrizioni (solo testo): l'elenco delle reti disponibili viene dallo stato, non da qui. */
export const NETWORK_BLURB: Record<Network, string> = {
  multilayer: "Feed-forward 29-25-3, weighted error",
  delays: "Layer-recurrent, delays 1:2, 10 neurons",
  cnn: "Conv 5×5 ×20 on 29×29 windows",
  lstm: "LSTM with 75 units",
  autoencoder: "Two sparse autoencoders + softmax",
};

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const when = (iso: string) => dateTime.format(new Date(iso));

export type Theme = "auto" | "light" | "dark";
export type SavedModels = Partial<Record<Network, EvalResult["meta"] | null>>;
export type Shown = { title: string; result: EvalResult; history: LossPoint[] | null; runId: number | null };
/** Una rete dentro di "Train all": le reti vengono addestrate una dopo l'altra. */
export type BatchItem = {
  network: Network;
  status: "pending" | "running" | "done" | "error" | "cancelled";
  job: Job | null;
  error: string | null;
};

/** Stato persistito in localStorage (stesse chiavi della versione a pagina singola). */
function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`epilessia.${key}`);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(`epilessia.${key}`, JSON.stringify(value)); } catch { /* storage non disponibile */ }
  }, [key, value]);
  return [value, setValue] as const;
}

interface AppState {
  // dati
  datasets: DatasetInfo[];
  currentDataset: DatasetInfo | undefined;
  networks: Network[]; // reti note al backend (chiavi di /api/models), nell'ordine del backend
  saved: SavedModels;
  history: RunSummary[]; // esecuzioni del dataset corrente, piu' recenti per prime
  // impostazioni
  dataset: string;
  selectDataset: (id: string) => void;
  balance: boolean; setBalance: (v: boolean) => void;
  classification: Classification; setClassification: (v: Classification) => void;
  specification: Specification; setSpecification: (v: Specification) => void;
  epochs: number; setEpochs: (v: number) => void;
  enc1: number; setEnc1: (v: number) => void;
  enc2: number; setEnc2: (v: number) => void;
  context: boolean; setContext: (v: boolean) => void;
  calibrate: boolean; setCalibrate: (v: boolean) => void;
  theme: Theme; setTheme: (v: Theme) => void;
  // lavori in corso
  job: Job | null;
  running: boolean;
  busy: string | null;
  error: string | null;
  setError: (e: string | null) => void;
  shown: Shown | null;
  batch: BatchItem[] | null; // "Train all": una voce per rete
  // azioni
  train: (network: Network) => Promise<void>;
  trainAll: () => Promise<void>;
  dismissBatch: () => void;
  test: (network: Network) => Promise<void>;
  testAll: () => Promise<void>;
  upload: (file: File | undefined) => Promise<void>;
  loadRun: (id: number) => Promise<boolean>;
  cancelJob: () => void;
  dismissJob: () => void;
  refreshHistory: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp fuori da <AppProvider>");
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [dataset, setDataset] = useStored("dataset", "synthetic");
  const [balance, setBalance] = useStored("balance", false);
  const [classification, setClassification] = useStored<Classification>("classification", "point");
  const [specification, setSpecification] = useStored<Specification>("specification", "prediction");
  const [epochs, setEpochs] = useStored("epochs", 50);
  const [enc1, setEnc1] = useStored("enc1", 25);
  const [enc2, setEnc2] = useStored("enc2", 25);
  const [context, setContext] = useStored("context", true);
  const [calibrate, setCalibrate] = useStored("calibrate", true);
  const [theme, setTheme] = useStored<Theme>("theme", "auto");

  const [saved, setSaved] = useState<SavedModels>({});
  // l'elenco non si svuota al cambio dataset: si aggiorna solo con una risposta valida
  const [networks, setNetworks] = useState<Network[]>([]);
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [shown, setShown] = useState<Shown | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [batch, setBatch] = useState<BatchItem[] | null>(null);
  const [batchActive, setBatchActive] = useState(false);
  const stopBatch = useRef(false);
  const timer = useRef<number>();
  const datasetRef = useRef(dataset);
  datasetRef.current = dataset;
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const networksRef = useRef(networks);
  networksRef.current = networks;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);

  const refreshDatasets = useCallback(
    () => api.datasets().then(setDatasets).catch((e: Error) => setError(e.message)), []);

  // le risposte arrivate dopo un cambio di dataset vengono scartate
  const refreshSaved = useCallback((ds: string = datasetRef.current) =>
    api.models(ds)
      .then((m) => {
        if (datasetRef.current !== ds) return;
        setSaved(m);
        setNetworks(Object.keys(m) as Network[]);
      })
      .catch(() => { if (datasetRef.current === ds) setSaved({}); }), []);
  const refreshHistoryFor = useCallback((ds: string = datasetRef.current) =>
    api.runs(ds)
      .then((r) => { if (datasetRef.current === ds) setHistory(r); })
      .catch(() => { if (datasetRef.current === ds) setHistory([]); }), []);
  const refreshHistory = useCallback(() => refreshHistoryFor(), [refreshHistoryFor]);

  useEffect(() => { refreshDatasets(); }, [refreshDatasets]);
  useEffect(() => { setSaved({}); refreshSaved(dataset); }, [dataset, refreshSaved]);
  useEffect(() => { setHistory([]); refreshHistoryFor(dataset); }, [dataset, refreshHistoryFor]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // se il dataset salvato non esiste piu' si torna al sintetico
  useEffect(() => {
    if (datasets.length && !datasets.some((d) => d.id === dataset)) setDataset("synthetic");
  }, [datasets, dataset, setDataset]);

  const selectDataset = useCallback((id: string) => {
    setDataset(id);
    setShown(null);
  }, [setDataset]);

  const jobActive = job?.state === "queued" || job?.state === "running";
  // durante "Train all" resta true anche tra una rete e la successiva
  const running = jobActive || batchActive;

  const poll = (id: string, network: Network, ds: string) => {
    api.job(id).then((j) => {
      setJob(j);
      if (j.state === "queued" || j.state === "running") {
        timer.current = window.setTimeout(() => poll(id, network, ds), 700);
      } else if (j.state === "done" && j.result) {
        setShown({
          title: `${NETWORK_LABEL[network]} · trained on ${ds}`,
          result: j.result, history: j.history, runId: j.result.run_id,
        });
        refreshSaved(ds);
        refreshHistoryFor(ds);
      } else if (j.state === "error") {
        setError(j.error);
      }
    }).catch((e: Error) => setError(e.message));
  };

  const train = async (network: Network) => {
    setError(null);
    if (network === "autoencoder" && enc2 > enc1) {
      setError("Number of features in the first encoder cannot be lower than in the second encoder");
      return;
    }
    try {
      const ds = dataset;
      const j = await api.train({ dataset: ds, network, balance, specification, classification, epochs, enc1, enc2, context, calibrate });
      setJob(j);
      poll(j.id, network, ds);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Interroga il job finche' non e' terminato; `onUpdate` riceve ogni aggiornamento. */
  const waitJob = (id: string, onUpdate: (j: Job) => void) =>
    new Promise<Job>((resolve, reject) => {
      const tick = () => api.job(id).then((j) => {
        onUpdate(j);
        if (j.state === "queued" || j.state === "running") timer.current = window.setTimeout(tick, 700);
        else resolve(j);
      }).catch(reject);
      tick();
    });

  const trainAll = async () => {
    setError(null);
    if (enc2 > enc1) {
      setError("Number of features in the first encoder cannot be lower than in the second encoder");
      return;
    }
    const ds = dataset;
    const params = { dataset: ds, balance, specification, classification, epochs, enc1, enc2, context, calibrate };
    const patch = (network: Network, p: Partial<BatchItem>) =>
      setBatch((b) => b && b.map((i) => (i.network === network ? { ...i, ...p } : i)));
    stopBatch.current = false;
    const nets = networks;
    setBatch(nets.map((network) => ({ network, status: "pending", job: null, error: null })));
    setBatchActive(true);
    try {
      // una alla volta: il backend addestra un solo modello per volta
      for (const network of nets) {
        if (stopBatch.current) { patch(network, { status: "cancelled" }); continue; }
        patch(network, { status: "running" });
        try {
          const first = await api.train({ ...params, network });
          setJob(first);
          patch(network, { job: first });
          const j = await waitJob(first.id, (u) => { setJob(u); patch(network, { job: u }); });
          if (j.state === "done" && j.result) {
            setShown({
              title: `${NETWORK_LABEL[network]} · trained on ${ds}`,
              result: j.result, history: j.history, runId: j.result.run_id,
            });
            patch(network, { status: "done" });
            refreshSaved(ds);
            refreshHistoryFor(ds);
          } else if (j.state === "error") {
            patch(network, { status: "error", error: j.error });
          } else {
            patch(network, { status: "cancelled" });
          }
        } catch (e) {
          patch(network, { status: "error", error: (e as Error).message });
        }
      }
    } finally {
      setBatchActive(false);
    }
  };

  const dismissBatch = () => { if (!batchActive) setBatch(null); };

  const runTest = async (network: Network) => {
    const ds = dataset;
    const result = await api.test({ dataset: ds, network, balance, classification });
    setShown({ title: `${NETWORK_LABEL[network]} · tested on ${ds}`, result, history: null, runId: result.run_id });
  };

  const test = async (network: Network) => {
    setError(null);
    setBusy(network);
    try {
      await runTest(network);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      refreshHistoryFor();
    }
  };

  const testAll = async () => {
    setError(null);
    setBusy("all");
    try {
      for (const n of networksRef.current) {
        if (!savedRef.current[n]) continue;
        setBusy(`all:${n}`);
        await runTest(n);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      refreshHistoryFor();
    }
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy("upload");
    try {
      const d = await api.upload(file);
      await refreshDatasets();
      selectDataset(d.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const loadRun = async (id: number) => {
    setError(null);
    try {
      const d = await api.run(id);
      if (d.dataset !== datasetRef.current) setDataset(d.dataset);
      setShown({
        title: `${NETWORK_LABEL[d.network]} · ${d.action === "train" ? "trained" : "tested"} on ${d.dataset} · ${when(d.created_at)}`,
        result: d.result, history: d.history, runId: d.id,
      });
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  // in "Train all" annulla la rete in corso e salta quelle ancora in coda
  const cancelJob = () => {
    if (batchActive) stopBatch.current = true;
    if (job && jobActive) api.cancel(job.id).catch((e: Error) => setError(e.message));
  };
  const dismissJob = () => { if (!running) setJob(null); };

  const value: AppState = {
    datasets, currentDataset: datasets.find((d) => d.id === dataset), networks, saved, history,
    dataset, selectDataset,
    balance, setBalance, classification, setClassification, specification, setSpecification,
    epochs, setEpochs, enc1, setEnc1, enc2, setEnc2, context, setContext, calibrate, setCalibrate,
    theme, setTheme,
    job, running, busy, error, setError, shown, batch,
    train, trainAll, dismissBatch, test, testAll, upload, loadRun, cancelJob, dismissJob, refreshHistory,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
