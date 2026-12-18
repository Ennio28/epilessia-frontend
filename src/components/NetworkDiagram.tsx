import { Component, type KeyboardEvent } from "react";
import type { LayerSpec, SavedNetwork } from "../api";
import { layerParams, layersOf, layoutDiagram, paramsConsistent, summarize, type DiagramColumn } from "../diagram";
import { stepHover } from "./Charts";

const CLASS_NAMES = ["Interictal", "Pre-ictal", "Ictal"] as const;
const CLASS_COLORS = ["var(--neutral)", "var(--s1)", "var(--s2)"] as const;

interface DiagramState { hover: number | null }

/** Righe del tooltip di un layer; i parametri solo se la loro somma torna col totale della rete. */
function layerFacts(l: LayerSpec, withParams: boolean): string[] {
  const facts = [`${l.units.toLocaleString("en-US")} ${l.kind === "conv" || l.kind === "pool" ? "maps" : "units"}`];
  if (l.shape && l.shape.length > 1) facts.push(`shape ${l.shape.join("×")}`);
  if (l.activation) facts.push(l.activation);
  if (l.delays?.length) facts.push(`delays ${l.delays.join(", ")}`);
  if (l.steps && l.steps > 1) facts.push(`${l.steps} time steps`);
  if (withParams) {
    const p = layerParams(l);
    if (p > 0) facts.push(`${p.toLocaleString("en-US")} parameters${l.decoderParams ? " (with decoder)" : ""}`);
  }
  return facts;
}

/** Schema della rete: una colonna per layer; i layer grandi sono abbreviati. */
export default class NetworkDiagram extends Component<{ n: SavedNetwork; compact?: boolean }, DiagramState> {
  state: DiagramState = { hover: null };

  private onKey = (e: KeyboardEvent) => {
    const count = layersOf(this.props.n).length;
    const next = stepHover(e.key, this.state.hover, count);
    if (next === undefined) return;
    e.preventDefault();
    this.setState({ hover: next });
  };

  private clear = () => this.setState({ hover: null });

  private renderColumn(c: DiagramColumn, on: boolean) {
    const h = c.bottom - c.top;
    if (c.shape === "maps") {
      const w = 2 * c.halfWidth - (c.stack - 1) * 8, hh = h - (c.stack - 1) * 6;
      return Array.from({ length: c.stack }, (_, k) => (
        <rect key={k} x={c.x - c.halfWidth + k * 8} y={c.top + (c.stack - 1 - k) * 6} width={w} height={hh} rx={3}
          className={`nd-map ${on ? "on" : ""}`} />
      ));
    }
    if (c.shape === "block") {
      return <rect x={c.x - c.halfWidth} y={c.top} width={2 * c.halfWidth} height={h} rx={8} className={`nd-block ${on ? "on" : ""}`} />;
    }
    return null;
  }

  private renderRing(c: DiagramColumn, compact: boolean) {
    if (!c.ring) return null;
    const top = c.top - 3, span = c.shape === "block" ? 18 : 10, lift = compact ? 12 : 18;
    const x0 = c.x - span, x1 = c.x + span;
    return (
      <g className="nd-ring">
        <path d={`M${x0},${top} C${x0 - 14},${top - lift} ${x1 + 14},${top - lift} ${x1},${top}`} fill="none" />
        <path d={`M${x1 - 4},${top - 5} L${x1},${top} L${x1 + 4},${top - 5}`} fill="none" />
        {!compact && <text x={c.x} y={top - lift - 3} textAnchor="middle" className="nd-sub">{c.ring}</text>}
      </g>
    );
  }

  render() {
    const { n, compact = false } = this.props;
    const { hover } = this.state;
    const layers = layersOf(n);
    const lay = layoutDiagram(layers, { compact });
    const exact = paramsConsistent(n, layers);
    const summary = `${summarize(n, layers)}${exact ? "" : " (approximate diagram)"}`;
    const cur = hover === null ? null : lay.columns[hover] ?? null;
    const curLayer = hover === null ? null : layers[hover] ?? null;

    return (
      <figure className={`chart-figure nd ${compact ? "nd-compact" : ""}`}>
        <div className="chart-wrap" style={{ maxWidth: lay.width * (compact ? 1.4 : 1.25) }}>
          <svg viewBox={`0 0 ${lay.width} ${lay.height}`} role="img" tabIndex={0} aria-label={summary}
            onKeyDown={this.onKey} onBlur={this.clear} onPointerLeave={this.clear}>
            <title>{summary}</title>
            {lay.bands.map((b) => (
              <polygon key={b.id} className={`nd-band ${hover !== null && (hover === b.fromLayer || hover === b.toLayer) ? "on" : ""}`}
                points={b.points.map((p) => p.join(",")).join(" ")} />
            ))}
            {lay.edges.map((e) => <line key={e.id} className="nd-edge" x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />)}

            {lay.columns.map((c) => (
              <g key={c.layer}>
                {hover === c.layer && (
                  <rect x={c.x - c.halfWidth - 8} y={lay.contentTop - 6} width={2 * c.halfWidth + 16}
                    height={lay.height - lay.contentTop - 2} className="crosshair-band" />
                )}
                {this.renderColumn(c, hover === c.layer)}
                {this.renderRing(c, compact)}
                <text x={c.x} y={compact ? 12 : 14} textAnchor="middle" className="nd-title">{c.title}</text>
                {!compact && <text x={c.x} y={30} textAnchor="middle" className="nd-sub">{c.subtitle}</text>}
                {c.shape === "block" && <text x={c.x} y={(c.top + c.bottom) / 2} textAnchor="middle" dominantBaseline="middle" className="nd-sub">{layers[c.layer].units}</text>}
              </g>
            ))}

            {lay.nodes.map((nd) => nd.ellipsis !== undefined ? (
              <text key={nd.id} x={nd.x} y={nd.y} textAnchor="middle" dominantBaseline="middle" className="nd-sub">{nd.ellipsis}</text>
            ) : (
              <g key={nd.id}>
                <circle cx={nd.x} cy={nd.y} r={nd.r} className={`nd-node ${hover === nd.layer ? "on" : ""}`}
                  style={nd.classIndex !== undefined ? { fill: CLASS_COLORS[nd.classIndex] } : undefined} />
                {!compact && nd.classIndex !== undefined && (
                  <text x={nd.x + nd.r + 8} y={nd.y} dominantBaseline="middle" className="nd-sub">{CLASS_NAMES[nd.classIndex]}</text>
                )}
              </g>
            ))}
            {lay.columns.map((c) => (
              <rect key={c.layer} x={c.x - c.halfWidth - 8} y={0} width={2 * c.halfWidth + 16} height={lay.height}
                fill="transparent" onPointerEnter={() => this.setState({ hover: c.layer })} />
            ))}
          </svg>
          {cur && curLayer && (
            <div className="tooltip" style={{ left: `${(cur.x / lay.width) * 100}%` }} role="status">
              <div className="tt-title">{curLayer.label}</div>
              {layerFacts(curLayer, exact).map((f) => <div className="tt-row" key={f}><span>{f}</span></div>)}
            </div>
          )}
        </div>
        <figcaption>
          <code>{n.architecture}</code>
          {!exact && <span className="nd-approx"> Approximate diagram</span>}
        </figcaption>
      </figure>
    );
  }
}
