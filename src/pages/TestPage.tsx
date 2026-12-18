import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, pct } from "../format";
import { routeHref } from "../router";
import { AppComponent, pairId, versionName, when } from "../state";

export default class TestPage extends AppComponent {
  render() {
    const { dataset, networks, saved, history, running, busy, classification, setClassification, test, testAll, pinned, unpin, features } = this.app;
    const versions = features.includes("model_versions");
    const trained = networks.filter((n) => saved[n]);
    const idle = !busy && !running;

    return (
      <>
        <PageHead title="Test"
          lead={`Evaluate the saved networks on “${dataset}”. Compare them side by side, then open any result for the full detail.`}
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
                const last = history.find((r) => r.action === "test" && r.network === n);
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
      </>
    );
  }
}
