import { useEffect } from "react";
import { PAGES, legacyRunHash, routeHref, useRoute } from "./router";
import { AppProvider, useApp } from "./state";
import DataPage from "./pages/DataPage";
import HistoryPage from "./pages/HistoryPage";
import OverviewPage from "./pages/OverviewPage";
import ResultsPage from "./pages/ResultsPage";
import TestPage from "./pages/TestPage";
import TrainPage from "./pages/TrainPage";

// i vecchi link /?run=12 diventano #/results/12 prima ancora del primo render
const legacy = legacyRunHash(window.location.search, window.location.hash);
if (legacy) window.history.replaceState(null, "", `${window.location.pathname}${legacy}`);

function JobPill() {
  const { job, running, dismissJob } = useApp();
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

function Shell() {
  const route = useRoute();
  const { datasets, dataset, selectDataset, theme, setTheme, error, setError, job, running } = useApp();

  useEffect(() => {
    const title = PAGES.find((p) => p.page === route.page)!.label;
    document.title = running && job ? `${Math.round(job.progress * 100)}% · Training…` : `${title} · Epilepsy detection`;
  }, [route.page, running, job]);

  // solo al cambio di pagina: il job si aggiorna ogni ~700 ms
  useEffect(() => { window.scrollTo(0, 0); }, [route.page, route.runId]);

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
        {route.page === "test" && <TestPage />}
        {route.page === "results" && <ResultsPage route={route} />}
        {route.page === "history" && <HistoryPage />}
      </main>
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
