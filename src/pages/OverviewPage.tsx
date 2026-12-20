import type { ReactNode } from "react";
import { Card, ClassBar, LinkButton, PageHead } from "../components/ui";
import { NETWORK_LABEL, pct } from "../format";
import { routeHref, type Page } from "../router";
import { AppComponent, when } from "../state";

interface Step { n: number; page: Page; title: string; status: string; done: boolean }

export default class OverviewPage extends AppComponent {
  render() {
    const { dataset, currentDataset: current, networks, saved, history, running, job } = this.app;

    const trained = networks.filter((n) => saved[n]).length;
    const tested = networks.filter((n) => history.some((r) => r.action === "test" && r.network === n && !r.model_dataset)).length;
    const last = history[0];

    const steps: Step[] = [
      { n: 1, page: "data", title: "Choose a dataset", status: current ? `Using “${current.name}”` : "Loading…", done: !!current && !current.error },
      { n: 2, page: "train", title: "Train a network", status: `${trained} of ${networks.length} trained`, done: trained > 0 },
      { n: 3, page: "test", title: "Test and compare", status: tested ? `${tested} tested` : "Not tested yet", done: tested > 0 },
      { n: 4, page: "results", title: "Review results", status: last ? `Latest: ${when(last.created_at)}` : "No runs yet", done: !!last },
    ];

    let next: { text: string; page: Page; cta: string };
    if (running) next = { text: `${job?.label ?? "A network"} is training (${Math.round((job?.progress ?? 0) * 100)}%).`, page: "train", cta: "Follow progress" };
    else if (trained === 0) next = { text: "No network is trained on this dataset yet. Start with a quick training.", page: "train", cta: "Train your first network" };
    else if (tested === 0) next = { text: "You have a trained network. See how well it detects and predicts seizures.", page: "test", cta: "Test it" };
    else if (trained < networks.length) next = { text: "Train another architecture to compare it with the ones you have.", page: "train", cta: "Train another network" };
    else next = { text: "All networks are trained and tested. Compare them side by side.", page: "test", cta: "Compare networks" };

    const goals: { page: Page; title: string; text: ReactNode }[] = [
      { page: "data", title: "Explore the data", text: "Pick a recording, upload your own .mat file, see how rare seizures are." },
      { page: "train", title: "Train a network", text: "Five architectures, with live progress and loss curve." },
      { page: "test", title: "Evaluate", text: "Point or Group mode, one network or all of them at once." },
      { page: "history", title: "Browse past runs", text: "Filter by type or network and reopen any result." },
    ];

    return (
      <>
        <PageHead title="Epilepsy detection & prediction"
          lead="Classifies EEG feature vectors as interictal, pre-ictal or ictal." />

        <Card title="What to do next" className="next-card">
          <div className="next-row">
            <p>{next.text}</p>
            <LinkButton page={next.page}>{next.cta} →</LinkButton>
          </div>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.n} className={s.done ? "done" : ""}>
                <a href={routeHref(s.page, s.page === "results" ? last?.id : null)}>
                  <span className="step-n" aria-hidden>{s.done ? "✓" : s.n}</span>
                  <span><b>{s.title}</b><small>{s.status}</small></span>
                </a>
              </li>
            ))}
          </ol>
        </Card>

        <div className="grid-2">
          <Card title="Current dataset" hint={dataset}
            actions={<LinkButton page="data" secondary>Change</LinkButton>}>
            {current && !current.error ? (
              <>
                <p className="subtle">{current.seizures} seizures · {current.hours} h · {current.samples?.toLocaleString()} vectors</p>
                {current.class_counts && <ClassBar counts={current.class_counts} />}
              </>
            ) : <p className="subtle">{current?.error ?? "Loading…"}</p>}
          </Card>

          <Card title="Latest run" hint={last ? when(last.created_at) : undefined}
            actions={last && <LinkButton page="results" runId={last.id} secondary>Open</LinkButton>}>
            {last ? (
              <>
                <p><b>{last.action === "train" ? "Training" : "Test"} · {NETWORK_LABEL[last.network]}</b></p>
                <dl className="mini-metrics">
                  <div><dt>Pre-ictal sensitivity</dt><dd>{pct(last.pre_sensitivity)}</dd></div>
                  <div><dt>Pre-ictal specificity</dt><dd>{pct(last.pre_specificity)}</dd></div>
                  <div><dt>Ictal sensitivity</dt><dd>{pct(last.ict_sensitivity)}</dd></div>
                  <div><dt>Ictal specificity</dt><dd>{pct(last.ict_specificity)}</dd></div>
                </dl>
              </>
            ) : <p className="subtle">Nothing has been run on this dataset yet.</p>}
          </Card>
        </div>

        <section aria-label="Pages">
          <h2 className="section-title">What do you want to do?</h2>
          <div className="goals">
            {goals.map((g) => (
              <a key={g.page} className="goal" href={routeHref(g.page)}>
                <b>{g.title}</b>
                <small>{g.text}</small>
              </a>
            ))}
          </div>
        </section>

        <p className="subtle disclaimer">Research and teaching tool — not a medical device.</p>
      </>
    );
  }
}
