import { Card, ClassBar, LinkButton, PageHead, Stat } from "../components/ui";
import { AppComponent } from "../state";

export default class DataPage extends AppComponent<object, { dragging: boolean }> {
  state = { dragging: false };

  render() {
    const { datasets, dataset, currentDataset: current, selectDataset, upload, busy } = this.app;
    const { dragging } = this.state;
    const uploading = busy === "upload";

    return (
      <>
        <PageHead title="Dataset"
          lead="Choose the patient recording to work on, or add your own. Each recording is one 29-feature vector per second." />

        <div className="grid-2 uneven">
          <Card title="Available datasets" hint="The selected dataset is used by every other page.">
            <div className="choices">
              {datasets.length === 0 && <p className="subtle">Loading…</p>}
              {datasets.map((d) => (
                <label key={d.id} className={`choice ${dataset === d.id ? "on" : ""}`}>
                  <input type="radio" name="dataset" checked={dataset === d.id} onChange={() => selectDataset(d.id)} />
                  <span>
                    <b>{d.name}</b>
                    <small>{d.error ? `Error: ${d.error}` : `${d.seizures} seizures · ${d.hours} h · ${d.samples?.toLocaleString()} vectors`}</small>
                  </span>
                </label>
              ))}
            </div>

            <label className={`dropzone ${dragging ? "over" : ""} ${uploading ? "busy" : ""}`}
              onDragOver={(e) => { e.preventDefault(); this.setState({ dragging: true }); }}
              onDragLeave={() => this.setState({ dragging: false })}
              onDrop={(e) => { e.preventDefault(); this.setState({ dragging: false }); upload(e.dataTransfer.files?.[0]); }}>
              <b>{uploading ? "Uploading…" : "Add a dataset"}</b>
              <small>Drop a .mat file here or click to browse. It must contain <code>FeatVectSel</code> (N×29) and <code>Trg</code> (N×1 of 0/1).</small>
              <input type="file" accept=".mat" hidden disabled={uploading}
                onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </Card>

          <Card title={current ? current.name : "Details"} hint="Summary of the selected dataset."
            actions={current && !current.error ? <LinkButton page="train">Train a network →</LinkButton> : undefined}>
            {current && !current.error ? (
              <>
                <div className="stats">
                  <Stat label="seizures" value={current.seizures ?? "–"} />
                  <Stat label="hours recorded" value={current.hours ?? "–"} />
                  <Stat label="feature vectors" value={current.samples?.toLocaleString() ?? "–"} />
                </div>
                {current.source === "combined" && (
                  <p className="subtle">
                    Combines patients {current.patients?.join(", ")}. Each patient is split in time on its own and
                    normalised on its own training data; the test set holds the last part of every patient.
                  </p>
                )}
                {current.class_counts && (
                  <>
                    <h3>Class distribution</h3>
                    <ClassBar counts={current.class_counts} />
                    <p className="subtle">
                      Seizures are rare, so the classes are heavily unbalanced. Use <b>Balance training set</b> on the Train page
                      if a network keeps predicting “interictal” for everything.
                    </p>
                  </>
                )}
              </>
            ) : (
              <p className="subtle">{current?.error ? `This file could not be read: ${current.error}` : "Select a dataset to see its details."}</p>
            )}
          </Card>
        </div>
      </>
    );
  }
}
