import { ResultView } from "../components/ResultView";
import { Card, EmptyState, LinkButton, PageHead } from "../components/ui";
import { AppComponent } from "../state";
import type { Route } from "../router";

interface ResultsState { copied: boolean; failed: number | null }

export default class ResultsPage extends AppComponent<{ route: Route }, ResultsState> {
  state: ResultsState = { copied: false, failed: null };
  private copyTimer: number | undefined;

  componentDidMount() {
    this.load();
  }

  componentDidUpdate(prev: { route: Route }) {
    if (prev.route.runId !== this.props.route.runId) this.load();
  }

  componentWillUnmount() {
    window.clearTimeout(this.copyTimer);
  }

  /** Apre l'esecuzione richiesta dall'URL, se non e' gia' quella mostrata. */
  private load() {
    const wanted = this.props.route.runId;
    this.setState({ failed: null });
    if (wanted && this.app.shown?.runId !== wanted) {
      this.app.loadRun(wanted).then((ok) => { if (!ok) this.setState({ failed: wanted }); });
    }
  }

  private copy = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/results/${this.app.shown?.runId ?? null}`;
    try {
      await navigator.clipboard.writeText(url);
      this.setState({ copied: true });
      this.copyTimer = window.setTimeout(() => this.setState({ copied: false }), 1500);
    } catch { /* clipboard non disponibile */ }
  };

  render() {
    const { shown } = this.app;
    const { copied, failed } = this.state;
    const wanted = this.props.route.runId;
    const loading = wanted !== null && shown?.runId !== wanted && failed !== wanted;
    const runId = shown?.runId ?? null;

    return (
      <>
        <PageHead title="Results" lead="Sensitivity, specificity and the confusion matrix of a training or test run."
          actions={runId ? <button className="secondary" onClick={this.copy}>{copied ? "Link copied" : "Copy link"}</button> : undefined} />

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
}
