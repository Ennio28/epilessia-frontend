import { api, type SavedNetwork } from "../api";
import { AppComponent } from "../state";

interface Props {
  n: SavedNetwork;
  onSaved: (updated: SavedNetwork) => void;
  onCancel: () => void;
}

interface NotesState { label: string; notes: string; saving: boolean; error: string | null }

/** Modulo per l'etichetta e le note di una versione; si mostra solo se il backend gestisce le versioni. */
export default class VersionNotes extends AppComponent<Props, NotesState> {
  state: NotesState = { label: this.props.n.label ?? "", notes: this.props.n.notes ?? "", saving: false, error: null };

  private save = async () => {
    const { n, onSaved } = this.props;
    if (!n.version) return;
    this.setState({ saving: true, error: null });
    try {
      const updated = await api.updateVersion(n.dataset, n.network, n.version, {
        label: this.state.label.trim() || null,
        notes: this.state.notes.trim() || null,
      });
      this.setState({ saving: false });
      onSaved(updated);
    } catch (e) {
      this.setState({ saving: false, error: (e as Error).message });
    }
  };

  render() {
    if (!this.app.features.includes("model_versions") || !this.props.n.version) return null;
    const { label, notes, saving, error } = this.state;
    const id = `notes-${this.props.n.dataset}-${this.props.n.network}-${this.props.n.version}`;

    return (
      <form className="nd-notes" onSubmit={(e) => { e.preventDefault(); this.save(); }}>
        <label htmlFor={`${id}-label`}>Label</label>
        <input id={`${id}-label`} type="text" value={label} maxLength={80} placeholder="e.g. baseline"
          onChange={(e) => this.setState({ label: e.target.value })} />
        <label htmlFor={`${id}-notes`}>Notes</label>
        <textarea id={`${id}-notes`} rows={3} value={notes} maxLength={2000}
          onChange={(e) => this.setState({ notes: e.target.value })} />
        {error && <p className="subtle" role="alert">{error}</p>}
        <div className="card-actions">
          <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
          <button type="button" className="secondary" disabled={saving} onClick={this.props.onCancel}>Cancel</button>
        </div>
      </form>
    );
  }
}
