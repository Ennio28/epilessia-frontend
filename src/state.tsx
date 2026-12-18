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

export const NETWORKS: { id: Network; blurb: string }[] = [
  { id: "multilayer", blurb: "Feed-forward 29-25-3, weighted error" },
  { id: "delays", blurb: "Layer-recurrent, delays 1:2, 10 neurons" },
  { id: "cnn", blurb: "Conv 5×5 ×20 on 29×29 windows" },
  { id: "lstm", blurb: "LSTM with 75 units" },
  { id: "autoencoder", blurb: "Two sparse autoencoders + softmax" },
];

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const when = (iso: string) => dateTime.format(new Date(iso));

export type Theme = "auto" | "light" | "dark";
export type SavedModels = Partial<Record<Network, EvalResult["meta"] | null>>;
export type Shown = { title: string; result: EvalResult; history: LossPoint[] | null; runId: number | null };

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
  // azioni
  train: (network: Network) => Promise<void>;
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
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [shown, setShown] = useState<Shown | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<number>();
  const datasetRef = useRef(dataset);
  datasetRef.current = dataset;
  const savedRef = useRef(saved);
  savedRef.current = saved;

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
      .then((m) => { if (datasetRef.current === ds) setSaved(m); })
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

  const running = job?.state === "queued" || job?.state === "running";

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
      for (const n of NETWORKS) {
        if (!savedRef.current[n.id]) continue;
        setBusy(`all:${n.id}`);
        await runTest(n.id);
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

  const cancelJob = () => { if (job) api.cancel(job.id).catch((e: Error) => setError(e.message)); };
  const dismissJob = () => { if (!running) setJob(null); };

  const value: AppState = {
    datasets, currentDataset: datasets.find((d) => d.id === dataset), saved, history,
    dataset, selectDataset,
    balance, setBalance, classification, setClassification, specification, setSpecification,
    epochs, setEpochs, enc1, setEnc1, enc2, setEnc2, context, setContext, calibrate, setCalibrate,
    theme, setTheme,
    job, running, busy, error, setError, shown,
    train, test, testAll, upload, loadRun, cancelJob, dismissJob, refreshHistory,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
