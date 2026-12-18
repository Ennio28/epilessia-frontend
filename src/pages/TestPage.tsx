import { Card, EmptyState, LinkButton, PageHead, Toggle } from "../components/ui";
import { NETWORK_LABEL, pct } from "../format";
import { routeHref } from "../router";
import { NETWORKS, useApp, when } from "../state";

export default function TestPage() {
  const { dataset, saved, history, running, busy, balance, setBalance, classification, setClassification, test, testAll } = useApp();
  const trained = NETWORKS.filter((n) => saved[n.id]);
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
          <Toggle checked={balance} onChange={setBalance} title="Balanced training set"
            hint="Selects the network variant trained with a balanced set. The test set is never balanced." />
        </div>
      </Card>

      <Card title="Networks" hint="The latest test of each network on this dataset is shown on the right.">
        {trained.length === 0 ? (
          <EmptyState title="No trained network for this dataset yet.">
            <LinkButton page="train">Train a network</LinkButton>
          </EmptyState>
        ) : (
          <ul className="networks tests">
            {NETWORKS.map((n) => {
              const meta = saved[n.id];
              const last = history.find((r) => r.action === "test" && r.network === n.id);
              return (
                <li key={n.id} className={meta ? "" : "dim"}>
                  <div className="net-main">
                    <b>{NETWORK_LABEL[n.id]}</b>
                    {meta
                      ? <small>Trained {when(meta.trained_at)} · {meta.epochs} epochs</small>
                      : <small>Not trained on this dataset — <a href={routeHref("train")}>train it</a></small>}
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
                    <button className="secondary" disabled={!meta || !idle} onClick={() => test(n.id)}>
                      {busy === n.id || busy === `all:${n.id}` ? "Testing…" : last ? "Test again" : "Test"}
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
