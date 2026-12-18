import { useEffect, useState } from "react";
import { ResultView } from "../components/ResultView";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { useApp } from "../state";
import type { Route } from "../router";

export default function ResultsPage({ route }: { route: Route }) {
  const { shown, loadRun } = useApp();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState<number | null>(null);
  const wanted = route.runId;

  useEffect(() => {
    setFailed(null);
    if (wanted && shown?.runId !== wanted) loadRun(wanted).then((ok) => { if (!ok) setFailed(wanted); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const loading = wanted !== null && shown?.runId !== wanted && failed !== wanted;
  const runId = shown?.runId ?? null;

  const copy = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/results/${runId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard non disponibile */ }
  };

  return (
    <>
      <PageHead title="Results" lead="Sensitivity, specificity and the confusion matrix of a training or test run."
        actions={runId ? <button className="secondary" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button> : undefined} />

      {loading ? (
        <Card title="Loading run…"><p className="subtle">Fetching run #{wanted}.</p></Card>
      ) : failed !== null && failed === wanted ? (
        <Card title={`Run #${wanted} not found`}>
          <EmptyState title="It may have been deleted from the history.">
            <LinkButton page="history">Open history</LinkButton>
          </EmptyState>
        </Card>
      ) : shown ? (
        <Card title={shown.title} className="results">
          <ResultView result={shown.result} history={shown.history} />
        </Card>
      ) : (
        <Card title="Nothing to show yet">
          <EmptyState title="Train or test a network to see its results here, or reopen an earlier run.">
            <LinkButton page="train">Train</LinkButton>
            <LinkButton page="test" secondary>Test</LinkButton>
            <LinkButton page="history" secondary>Open history</LinkButton>
          </EmptyState>
        </Card>
      )}
    </>
  );
}
