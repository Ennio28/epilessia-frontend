import { Component, createContext, type ReactNode } from "react";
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

/** Impostazioni persistite in localStorage (`epilessia.<chiave>`: stesse chiavi della versione a pagina singola). */
interface Persisted {
  dataset: string;
  balance: boolean;
  classification: Classification;
  specification: Specification;
  epochs: number;
  enc1: number;
  enc2: number;
  context: boolean;
  calibrate: boolean;
  theme: Theme;
}

const STORED_DEFAULTS: Persisted = {
  dataset: "synthetic", balance: false, classification: "point", specification: "prediction",
  epochs: 50, enc1: 25, enc2: 25, context: true, calibrate: true, theme: "auto",
};
const STORED_KEYS = Object.keys(STORED_DEFAULTS) as (keyof Persisted)[];

function readStored(): Persisted {
  const out: Record<string, unknown> = { ...STORED_DEFAULTS };
  for (const key of STORED_KEYS) {
    try {
      const raw = localStorage.getItem(`epilessia.${key}`);
      if (raw !== null) out[key] = JSON.parse(raw);
    } catch { /* valore illeggibile: resta il default */ }
  }
  return out as unknown as Persisted;
}

interface ProviderState extends Persisted {
  datasets: DatasetInfo[];
  saved: SavedModels;
  // l'elenco non si svuota al cambio dataset: si aggiorna solo con una risposta valida
  networks: Network[]; // reti note al backend (chiavi di /api/models), nell'ordine del backend
  history: RunSummary[]; // esecuzioni del dataset corrente, piu' recenti per prime
  shown: Shown | null;
  job: Job | null;
  error: string | null;
  busy: string | null;
  batch: BatchItem[] | null;
  batchActive: boolean;
}

/** Quello che i componenti leggono dal context. */
export interface AppState {
  // dati
  datasets: DatasetInfo[];
  currentDataset: DatasetInfo | undefined;
  networks: Network[];
  saved: SavedModels;
  history: RunSummary[];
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
  refreshSaved: () => Promise<void>;
}

/** I job vivono nella memoria del backend: dopo un riavvio del server non esistono piu'. */
export function jobError(e: Error): string {
  return /job non trovato|failed to fetch|networkerror/i.test(e.message)
    ? "The server was restarted or is unreachable, so this training was lost. Start it again."
    : e.message;
}

const Ctx = createContext<AppState | null>(null);

/**
 * Base dei componenti che leggono lo stato condiviso: `this.app` e' il valore di `AppProvider`.
 * (Le classi non possono usare hook: il context arriva tramite `static contextType`.)
 */
export abstract class AppComponent<P = object, S = object> extends Component<P, S> {
  static contextType = Ctx;
  declare context: AppState | null;

  protected get app(): AppState {
    if (!this.context) throw new Error("Componente fuori da <AppProvider>");
    return this.context;
  }
}

export class AppProvider extends Component<{ children: ReactNode }, ProviderState> {
  state: ProviderState = {
    ...readStored(),
    datasets: [], saved: {}, networks: [], history: [],
    shown: null, job: null, error: null, busy: null, batch: null, batchActive: false,
  };

  // non e' stato di rendering: serve solo ai cicli asincroni
  private stopBatch = false;
  private timer: number | undefined;

  componentDidMount() {
    this.applyTheme();
    this.persist();
    this.refreshDatasets();
    this.loadDataset(this.state.dataset);
  }

  componentDidUpdate(_props: unknown, prev: ProviderState) {
    const s = this.state;
    if (s.theme !== prev.theme) this.applyTheme();
    this.persist(prev);
    if (s.dataset !== prev.dataset) this.loadDataset(s.dataset);
    // se il dataset salvato non esiste piu' si torna al sintetico
    if ((s.datasets !== prev.datasets || s.dataset !== prev.dataset)
      && s.datasets.length && !s.datasets.some((d) => d.id === s.dataset)) {
      this.setState({ dataset: "synthetic" });
    }
  }

  componentWillUnmount() {
    window.clearTimeout(this.timer);
  }

  // ------------------------------------------------------------ effetti collaterali
  private applyTheme() {
    const root = document.documentElement;
    if (this.state.theme === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", this.state.theme);
  }

  private persist(prev?: ProviderState) {
    for (const key of STORED_KEYS) {
      if (prev && prev[key] === this.state[key]) continue;
      try { localStorage.setItem(`epilessia.${key}`, JSON.stringify(this.state[key])); } catch { /* storage non disponibile */ }
    }
  }

  private loadDataset(ds: string) {
    this.setState({ saved: {}, history: [] });
    this.refreshSaved(ds);
    this.refreshHistoryFor(ds);
  }

  // ------------------------------------------------------------ caricamento dati
  // le risposte arrivate dopo un cambio di dataset vengono scartate
  private refreshDatasets = () =>
    api.datasets().then((datasets) => this.setState({ datasets })).catch((e: Error) => this.setState({ error: e.message }));

  private refreshSaved = (ds: string = this.state.dataset) =>
    api.models(ds)
      .then((m) => {
        if (this.state.dataset !== ds) return;
        this.setState({ saved: m, networks: Object.keys(m) as Network[] });
      })
      .catch(() => { if (this.state.dataset === ds) this.setState({ saved: {} }); });

  private refreshHistoryFor = (ds: string = this.state.dataset) =>
    api.runs(ds)
      .then((history) => { if (this.state.dataset === ds) this.setState({ history }); })
      .catch(() => { if (this.state.dataset === ds) this.setState({ history: [] }); });

  private refreshHistory = () => this.refreshHistoryFor();
  private refreshSavedNow = async () => { await this.refreshSaved(); };

  // ------------------------------------------------------------ impostazioni
  private setter<K extends keyof Persisted>(key: K) {
    return (value: Persisted[K]) => this.setState({ [key]: value } as unknown as Pick<ProviderState, K>);
  }
  private setBalance = this.setter("balance");
  private setClassification = this.setter("classification");
  private setSpecification = this.setter("specification");
  private setEpochs = this.setter("epochs");
  private setEnc1 = this.setter("enc1");
  private setEnc2 = this.setter("enc2");
  private setContext = this.setter("context");
  private setCalibrate = this.setter("calibrate");
  private setTheme = this.setter("theme");

  private selectDataset = (id: string) => this.setState({ dataset: id, shown: null });
  private setError = (error: string | null) => this.setState({ error });

  // ------------------------------------------------------------ job
  private get jobActive() {
    const { job } = this.state;
    return job?.state === "queued" || job?.state === "running";
  }

  // durante "Train all" resta true anche tra una rete e la successiva
  private get running() {
    return this.jobActive || this.state.batchActive;
  }

  private poll = (id: string, network: Network, ds: string) => {
    api.job(id).then((j) => {
      this.setState({ job: j });
      if (j.state === "queued" || j.state === "running") {
        this.timer = window.setTimeout(() => this.poll(id, network, ds), 700);
      } else if (j.state === "done" && j.result) {
        this.setState({
          shown: {
            title: `${NETWORK_LABEL[network]} · trained on ${ds}`,
            result: j.result, history: j.history, runId: j.result.run_id,
          },
        });
        this.refreshSaved(ds);
        this.refreshHistoryFor(ds);
      } else if (j.state === "error") {
        this.setState({ error: j.error });
      }
    }).catch((e: Error) => this.setState((s) => ({
      error: jobError(e),
      // il job non esiste piu': lo si segna come fallito, cosi' i pulsanti si riabilitano
      job: s.job && s.job.id === id ? { ...s.job, state: "error", error: jobError(e) } : s.job,
    })));
  };

  private train = async (network: Network) => {
    const { dataset, balance, specification, classification, epochs, enc1, enc2, context, calibrate } = this.state;
    this.setState({ error: null });
    if (network === "autoencoder" && enc2 > enc1) {
      this.setState({ error: "Number of features in the first encoder cannot be lower than in the second encoder" });
      return;
    }
    try {
      const j = await api.train({ dataset, network, balance, specification, classification, epochs, enc1, enc2, context, calibrate });
      this.setState({ job: j });
      this.poll(j.id, network, dataset);
    } catch (e) {
      this.setState({ error: (e as Error).message });
    }
  };

  /** Interroga il job finche' non e' terminato; `onUpdate` riceve ogni aggiornamento. */
  private waitJob = (id: string, onUpdate: (j: Job) => void) =>
    new Promise<Job>((resolve, reject) => {
      const tick = () => api.job(id).then((j) => {
        onUpdate(j);
        if (j.state === "queued" || j.state === "running") this.timer = window.setTimeout(tick, 700);
        else resolve(j);
      }).catch(reject);
      tick();
    });

  private patchBatch(network: Network, p: Partial<BatchItem>) {
    this.setState((s) => ({ batch: s.batch && s.batch.map((i) => (i.network === network ? { ...i, ...p } : i)) }));
  }

  private trainAll = async () => {
    const { dataset: ds, balance, specification, classification, epochs, enc1, enc2, context, calibrate } = this.state;
    this.setState({ error: null });
    if (enc2 > enc1) {
      this.setState({ error: "Number of features in the first encoder cannot be lower than in the second encoder" });
      return;
    }
    const params = { dataset: ds, balance, specification, classification, epochs, enc1, enc2, context, calibrate };
    this.stopBatch = false;
    const nets = this.state.networks;
    this.setState({
      batch: nets.map((network) => ({ network, status: "pending" as const, job: null, error: null })),
      batchActive: true,
    });
    try {
      // una alla volta: il backend addestra un solo modello per volta
      for (const network of nets) {
        if (this.stopBatch) { this.patchBatch(network, { status: "cancelled" }); continue; }
        this.patchBatch(network, { status: "running" });
        try {
          const first = await api.train({ ...params, network });
          this.setState({ job: first });
          this.patchBatch(network, { job: first });
          const j = await this.waitJob(first.id, (u) => { this.setState({ job: u }); this.patchBatch(network, { job: u }); });
          if (j.state === "done" && j.result) {
            this.setState({
              shown: {
                title: `${NETWORK_LABEL[network]} · trained on ${ds}`,
                result: j.result, history: j.history, runId: j.result.run_id,
              },
            });
            this.patchBatch(network, { status: "done" });
            this.refreshSaved(ds);
            this.refreshHistoryFor(ds);
          } else if (j.state === "error") {
            this.patchBatch(network, { status: "error", error: j.error });
          } else {
            this.patchBatch(network, { status: "cancelled" });
          }
        } catch (e) {
          this.patchBatch(network, { status: "error", error: jobError(e as Error) });
          this.setState((s) => ({ job: s.job && s.job.state === "running" ? { ...s.job, state: "error" } : s.job }));
        }
      }
    } finally {
      this.setState({ batchActive: false });
    }
  };

  private dismissBatch = () => { if (!this.state.batchActive) this.setState({ batch: null }); };

  // in "Train all" annulla la rete in corso e salta quelle ancora in coda
  private cancelJob = () => {
    const { job, batchActive } = this.state;
    if (batchActive) this.stopBatch = true;
    if (job && this.jobActive) api.cancel(job.id).catch((e: Error) => this.setState({ error: e.message }));
  };

  private dismissJob = () => { if (!this.running) this.setState({ job: null }); };

  // ------------------------------------------------------------ test, upload, storico
  private runTest = async (network: Network) => {
    const { dataset: ds, balance, classification } = this.state;
    const result = await api.test({ dataset: ds, network, balance, classification });
    this.setState({
      shown: { title: `${NETWORK_LABEL[network]} · tested on ${ds}`, result, history: null, runId: result.run_id },
    });
  };

  private test = async (network: Network) => {
    this.setState({ error: null, busy: network });
    try {
      await this.runTest(network);
    } catch (e) {
      this.setState({ error: (e as Error).message });
    } finally {
      this.setState({ busy: null });
      this.refreshHistoryFor();
    }
  };

  private testAll = async () => {
    this.setState({ error: null, busy: "all" });
    try {
      for (const n of this.state.networks) {
        if (!this.state.saved[n]) continue;
        this.setState({ busy: `all:${n}` });
        await this.runTest(n);
      }
    } catch (e) {
      this.setState({ error: (e as Error).message });
    } finally {
      this.setState({ busy: null });
      this.refreshHistoryFor();
    }
  };

  private upload = async (file: File | undefined) => {
    if (!file) return;
    this.setState({ error: null, busy: "upload" });
    try {
      const d = await api.upload(file);
      await this.refreshDatasets();
      this.selectDataset(d.id);
    } catch (e) {
      this.setState({ error: (e as Error).message });
    } finally {
      this.setState({ busy: null });
    }
  };

  private loadRun = async (id: number) => {
    this.setState({ error: null });
    try {
      const d = await api.run(id);
      this.setState((s) => ({
        dataset: d.dataset !== s.dataset ? d.dataset : s.dataset,
        shown: {
          title: `${NETWORK_LABEL[d.network]} · ${d.action === "train" ? "trained" : "tested"} on ${d.dataset} · ${when(d.created_at)}`,
          result: d.result, history: d.history, runId: d.id,
        },
      }));
      return true;
    } catch (e) {
      this.setState({ error: (e as Error).message });
      return false;
    }
  };

  render() {
    const s = this.state;
    const value: AppState = {
      datasets: s.datasets, currentDataset: s.datasets.find((d) => d.id === s.dataset),
      networks: s.networks, saved: s.saved, history: s.history,
      dataset: s.dataset, selectDataset: this.selectDataset,
      balance: s.balance, setBalance: this.setBalance,
      classification: s.classification, setClassification: this.setClassification,
      specification: s.specification, setSpecification: this.setSpecification,
      epochs: s.epochs, setEpochs: this.setEpochs,
      enc1: s.enc1, setEnc1: this.setEnc1,
      enc2: s.enc2, setEnc2: this.setEnc2,
      context: s.context, setContext: this.setContext,
      calibrate: s.calibrate, setCalibrate: this.setCalibrate,
      theme: s.theme, setTheme: this.setTheme,
      job: s.job, running: this.running, busy: s.busy, error: s.error, setError: this.setError,
      shown: s.shown, batch: s.batch,
      train: this.train, trainAll: this.trainAll, dismissBatch: this.dismissBatch,
      test: this.test, testAll: this.testAll, upload: this.upload, loadRun: this.loadRun,
      cancelJob: this.cancelJob, dismissJob: this.dismissJob, refreshHistory: this.refreshHistory,
      refreshSaved: this.refreshSavedNow,
    };
    return <Ctx.Provider value={value}>{this.props.children}</Ctx.Provider>;
  }
}
