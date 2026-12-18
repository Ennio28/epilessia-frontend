import { Component } from "react";
import { PAGES, legacyRunHash, parseRoute, routeHref, type Route } from "./router";
import { AppComponent, AppProvider } from "./state";
import DataPage from "./pages/DataPage";
import HistoryPage from "./pages/HistoryPage";
import NetworksPage from "./pages/NetworksPage";
import OverviewPage from "./pages/OverviewPage";
import ResultsPage from "./pages/ResultsPage";
import TestPage from "./pages/TestPage";
import TrainPage from "./pages/TrainPage";

// i vecchi link /?run=12 diventano #/results/12 prima ancora del primo render
const legacy = legacyRunHash(window.location.search, window.location.hash);
if (legacy) window.history.replaceState(null, "", `${window.location.pathname}${legacy}`);

class JobPill extends AppComponent {
  render() {
    const { job, running, dismissJob } = this.app;
    if (!job) return null;
    const pct = Math.round(job.progress * 100);
    const [label, href] = running ? [`Training ${job.label} · ${pct}%`, routeHref("train")]
      : job.state === "done" ? [`✓ ${job.label} trained`, routeHref("results", job.result?.run_id)]
      : [`${job.label}: ${job.state}`, routeHref("train")];
    return (
      <a className={`pill ${running ? "running" : job.state}`} href={href} role="status" onClick={dismissJob}>
        {running && <progress value={job.progress} max={1} aria-hidden />}
        {label}
      </a>
    );
  }
}

class Shell extends AppComponent<object, { route: Route }> {
  state = { route: parseRoute(window.location.hash) };

  componentDidMount() {
    window.addEventListener("hashchange", this.onHashChange);
    this.syncTitle();
    window.scrollTo(0, 0);
  }

  componentDidUpdate(_props: object, prev: { route: Route }) {
    this.syncTitle();
    // solo al cambio di pagina: il job si aggiorna ogni ~700 ms
    const { route } = this.state;
    if (route.page !== prev.route.page || route.runId !== prev.route.runId) window.scrollTo(0, 0);
  }

  componentWillUnmount() {
    window.removeEventListener("hashchange", this.onHashChange);
  }

  private onHashChange = () => this.setState({ route: parseRoute(window.location.hash) });

  private syncTitle() {
    const { job, running } = this.app;
    const title = PAGES.find((p) => p.page === this.state.route.page)!.label;
    document.title = running && job ? `${Math.round(job.progress * 100)}% · Training…` : `${title} · Epilepsy detection`;
  }

  render() {
    const { route } = this.state;
    const { datasets, dataset, selectDataset, theme, setTheme, error, setError } = this.app;

    return (
      <>
        <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById("content")?.focus(); }}>
          Skip to content
        </a>
        <header className="topbar">
          <div className="topbar-inner">
            <a className="brand" href={routeHref("overview")}>Epilessia</a>
            <nav aria-label="Main">
              {PAGES.map((p) => (
                <a key={p.page} href={routeHref(p.page)} aria-current={route.page === p.page ? "page" : undefined}>{p.label}</a>
              ))}
            </nav>
            <div className="top-tools">
              <JobPill />
              <label className="dataset-pick">
                <span className="sr">Dataset</span>
                <select value={dataset} onChange={(e) => selectDataset(e.target.value)} aria-label="Dataset">
                  {datasets.length === 0 && <option value={dataset}>{dataset}</option>}
                  {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <button className="ghost" onClick={() => setTheme(theme === "auto" ? "light" : theme === "light" ? "dark" : "auto")}
                aria-label={`Theme: ${theme}. Click to change`}>
                Theme: {theme}
              </button>
            </div>
          </div>
        </header>

        <main className="app" id="content" tabIndex={-1}>
          {error && (
            <div className="error" role="alert">
              <span>{error}</span>
              <button className="ghost" onClick={() => setError(null)} aria-label="Dismiss">×</button>
            </div>
          )}
          {route.page === "overview" && <OverviewPage />}
          {route.page === "data" && <DataPage />}
          {route.page === "train" && <TrainPage />}
          {route.page === "networks" && <NetworksPage />}
          {route.page === "test" && <TestPage />}
          {route.page === "results" && <ResultsPage route={route} />}
          {route.page === "history" && <HistoryPage />}
        </main>
      </>
    );
  }
}

export default class App extends Component {
  render() {
    return (
      <AppProvider>
        <Shell />
      </AppProvider>
    );
  }
}
