import { api, type RunSummary } from "../api";
import { DeltaValue } from "../components/VersionCompare";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { crossComparison, testTargets } from "../compare";
import { NETWORK_LABEL, auc, pct } from "../format";
import { routeHref } from "../router";
import { AppComponent, pairId, versionName, when } from "../state";

export default class TestPage extends AppComponent<object, { runs: RunSummary[] }> {
  state = { runs: [] as RunSummary[] };

  componentDidMount() {
    this.loadRuns();
  }

  componentDidUpdate() {
    // i test su altri dataset sono salvati con il dataset di destinazione: si rileggono a ogni test concluso,
    // al cambio di dataset e quando il backend dichiara la capacita' (arriva dopo il primo render)
    const { busy, dataset, features } = this.app;
    if ((this.seenBusy && !busy) || (features.includes("cross_dataset_test") && this.loadedFor !== dataset)) this.loadRuns();
    this.seenBusy = busy;
  }

  // solo per riconoscere i cambiamenti (non e' stato di rendering)
  private seenBusy: string | null = null;
  private loadedFor: string | null = null;

  private loadRuns() {
    const ds = this.app.dataset;
    if (!this.app.features.includes("cross_dataset_test")) return;
    this.loadedFor = ds;
    api.runs().then((runs) => { if (this.app.dataset === ds) this.setState({ runs }); }).catch(() => this.setState({ runs: [] }));
  }

  /** Confronto della stessa rete su dataset diversi da quello di training. */
  private comparison() {
    const { dataset, networks, saved } = this.app;
    const groups = crossComparison(this.state.runs, dataset);
    const nets = networks.filter((n) => saved[n] && groups.has(n));
    if (!nets.length) return null;
    return (
      <Card title="Same network, different datasets"
        hint={`Networks trained on “${dataset}” and the latest test on each dataset. On “${dataset}” itself only the held-out test block is used; on any other dataset the whole recording is, since the network never saw it.`}>
        {nets.map((n) => (
          <div key={n} className="table-wrap">
            <table>
              <caption><b>{NETWORK_LABEL[n]}</b></caption>
              <thead>
                <tr>
                  <th>Tested on</th>
                  <th className="num">Pre-ictal AUC</th><th className="num">vs training dataset</th><th className="num">sens. / spec.</th>
                  <th className="num">Ictal AUC</th><th className="num">vs training dataset</th><th className="num">sens. / spec.</th><th />
                </tr>
              </thead>
              <tbody>
                {groups.get(n)!.map((r) => (
                  <tr key={r.dataset}>
                    <th scope="row">{r.dataset}{r.own && <span className="badge">trained here</span>}</th>
                    <td className="num">{auc(r.run.pre_auc)}</td>
                    <td className="num">{r.own ? "–" : <DeltaValue value={r.dPreAuc} />}</td>
                    <td className="num">{pct(r.run.pre_sensitivity, 0)} / {pct(r.run.pre_specificity, 0)}</td>
                    <td className="num">{auc(r.run.ict_auc)}</td>
                    <td className="num">{r.own ? "–" : <DeltaValue value={r.dIctAuc} />}</td>
                    <td className="num">{pct(r.run.ict_sensitivity, 0)} / {pct(r.run.ict_specificity, 0)}</td>
                    <td><a href={routeHref("results", r.run.id)}>Open</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="subtle note">A drop in AUC on another dataset means the network learned this patient rather than seizures in general.</p>
      </Card>
    );
  }

  render() {
    const { dataset, datasets, networks, saved, history, running, busy, classification, setClassification, test, testAll, pinned, unpin, features, testDataset, setTestDataset } = this.app;
    const versions = features.includes("model_versions");
    const cross = features.includes("cross_dataset_test");
    const targets = testTargets(datasets, dataset);
    const target = cross && testDataset && targets.includes(testDataset) ? testDataset : null;
    const trained = networks.filter((n) => saved[n]);
    const idle = !busy && !running;

    return (
      <>
        <PageHead title="Test"
          lead={target
            ? `Evaluate the networks trained on “${dataset}” on the whole recording of “${target}”, a dataset they never saw. Compare them side by side, then open any result for the full detail.`
            : `Evaluate the saved networks on “${dataset}”. Compare them side by side, then open any result for the full detail.`}
          actions={trained.length > 1 ? (
            <button disabled={!idle} onClick={testAll}>
              {busy?.startsWith("all") ? `Testing ${NETWORK_LABEL[busy.slice(4) as keyof typeof NETWORK_LABEL] ?? "…"}…` : `Test all ${trained.length} networks`}
            </button>
          ) : undefined} />

        <Card title="Test settings" hint="Applied to every test below.">
          <div className="settings-grid">
            <fieldset>
              <legend>Classification</legend>
              {(["point", "group"] as const).map((c) => (
                <label key={c} className="radio">
                  <input type="radio" name="classification" checked={classification === c} onChange={() => setClassification(c)} />
                  <span>{c === "point" ? "Point" : "Group"}<small>{c === "point" ? "each vector on its own" : "needs 9 of 10 consecutive agreeing points"}</small></span>
                </label>
              ))}
            </fieldset>
            {cross && targets.length > 0 && (
              <div>
                <label className="field">
                  Test on
                  <select value={target ?? ""} onChange={(e) => setTestDataset(e.target.value || null)} disabled={!idle}>
                    <option value="">{dataset} (training dataset)</option>
                    {targets.map((id) => <option key={id} value={id}>{id}</option>)}
                  </select>
                </label>
                <small className="subtle">
                  {target ? `Uses the networks trained on “${dataset}” and the whole recording of “${target}”.`
                    : "Pick another dataset to see how the networks generalise to a patient they never saw."}
                </small>
              </div>
            )}
            <p className="subtle">{versions
              ? "Each test uses the latest version of the network saved for this dataset, unless you pinned another one from the Networks page. "
              : "Each test uses the latest network saved for this dataset, "}
              {versions ? "It runs with the settings that version was trained with. " : "with the settings it was trained with. "}
              The test set is never balanced.</p>
          </div>
        </Card>

        <Card title="Networks" hint={versions ? "The latest test of each network on this dataset is shown on the right (it may be of another version)."
            : "The latest test of each network on this dataset is shown on the right."}>
          {trained.length === 0 ? (
            <EmptyState title="No trained network for this dataset yet.">
              <LinkButton page="train">Train a network</LinkButton>
            </EmptyState>
          ) : (
            <ul className="networks tests">
              {networks.map((n) => {
                const meta = saved[n];
                const last = history.find((r) => r.action === "test" && r.network === n && !r.model_dataset);
                const pin = versions ? pinned[pairId(dataset, n)] : undefined;
                return (
                  <li key={n} className={meta ? "" : "dim"}>
                    <div className="net-main">
                      <b>{NETWORK_LABEL[n]}</b>
                      {meta
                        ? <small>Trained {when(meta.trained_at)} · {meta.epochs} epochs</small>
                        : <small>Not trained on this dataset — <a href={routeHref("train")}>train it</a></small>}
                      {meta && pin && (
                        <small className="pinned">
                          <span className="badge">Pinned: {versionName(pin)}</span>{" "}
                          <button className="ghost" onClick={() => unpin(dataset, n)}>Use latest</button>
                        </small>
                      )}
                    </div>
                    <div className="last-test">
                      {last ? (
                        <a href={routeHref("results", last.id)} title={`Open the test from ${when(last.created_at)}`}>
                          <span><i className="key-box" style={{ background: "var(--s1)" }} />Pre-ictal <b>{pct(last.pre_sensitivity)}</b> sens. · <b>{pct(last.pre_specificity)}</b> spec.</span>
                          <span><i className="key-box" style={{ background: "var(--s2)" }} />Ictal <b>{pct(last.ict_sensitivity)}</b> sens. · <b>{pct(last.ict_specificity)}</b> spec.</span>
                        </a>
                      ) : meta ? <span className="subtle">Not tested yet</span> : null}
                    </div>
                    <div className="net-actions">
                      <button className="secondary" disabled={!meta || !idle} onClick={() => test(n)}>
                        {busy === n || busy === `all:${n}` ? "Testing…" : last ? "Test again" : "Test"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {running && <p className="subtle note">A training is running — tests are disabled until it finishes.</p>}
        </Card>
        {cross && this.comparison()}
      </>
    );
  }
}
