import { Component, createRef, type KeyboardEvent, type PointerEvent } from "react";
import type { LossPoint, Timeline } from "../api";
import { niceTicks, runs, timelinePosition } from "../format";

const CLASSES = [
  { name: "Interictal", color: "var(--neutral)" },
  { name: "Pre-ictal", color: "var(--s1)" },
  { name: "Ictal", color: "var(--s2)" },
] as const;

/** Posizione (0..1) del puntatore dentro l'elemento. */
function fraction(e: PointerEvent<Element>, el: Element | null): number {
  const box = el?.getBoundingClientRect();
  if (!box || box.width === 0) return 0;
  return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
}

/** Cella evidenziata dopo un tasto (frecce / Esc); `undefined` se il tasto non interessa. */
export function stepHover(key: string, hover: number | null, n: number): number | null | undefined {
  if (key === "ArrowLeft") return Math.max(0, (hover ?? n) - 1);
  if (key === "ArrowRight") return Math.min(n - 1, (hover ?? -1) + 1);
  if (key === "Escape") return null;
  return undefined;
}

class Legend extends Component<{ items: readonly { name: string; color: string; line?: boolean }[] }> {
  render() {
    return (
      <ul className="legend">
        {this.props.items.map((i) => (
          <li key={i.name}>
            <span className={i.line ? "key-line" : "key-box"} style={{ background: i.color }} />
            {i.name}
          </li>
        ))}
      </ul>
    );
  }
}

interface HoverState { hover: number | null }

// ------------------------------------------------------------------------- loss
export class LossChart extends Component<{ history: LossPoint[] }, HoverState> {
  state: HoverState = { hover: null };
  private svg = createRef<SVGSVGElement>();

  private onKey = (e: KeyboardEvent) => {
    const n = this.props.history.length;
    this.setState((s) => {
      const next = stepHover(e.key, s.hover, n);
      return next === undefined ? null : { hover: next };
    });
  };

  render() {
    const { history } = this.props;
    const { hover } = this.state;
    if (history.length < 2) return null;

    const W = 900, H = 230, L = 50, R = 16, T = 10, B = 28;
    const hasVal = history.some((h) => h.val_loss !== null);
    const values = history.flatMap((h) => [h.train_loss, h.val_loss]).filter((v): v is number => v !== null);
    const lo = Math.min(...values), hi = Math.max(...values);
    const yTicks = niceTicks(lo, hi);
    const y0 = Math.min(lo, yTicks[0]), y1 = Math.max(hi, yTicks[yTicks.length - 1]);
    const n = history.length;
    const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
    const y = (v: number) => T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - T - B);
    const path = (get: (h: LossPoint) => number | null) => {
      let d = "", pen = false;
      history.forEach((h, i) => {
        const v = get(h);
        if (v === null) { pen = false; return; }
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      return d;
    };
    const xTicks = [0, 1, 2, 3].map((k) => Math.round((k / 3) * (n - 1)));
    const onMove = (e: PointerEvent<SVGSVGElement>) => {
      const f = (fraction(e, this.svg.current) * W - L) / (W - L - R);
      this.setState({ hover: Math.min(n - 1, Math.max(0, Math.round(f * (n - 1)))) });
    };
    const clear = () => this.setState({ hover: null });
    const point = hover === null ? null : history[hover];
    const last = history[n - 1];

    return (
      <figure className="chart-figure">
        {hasVal && <Legend items={[{ name: "Training", color: "var(--s1)", line: true }, { name: "Validation", color: "var(--s2)", line: true }]} />}
        <div className="chart-wrap">
          <svg ref={this.svg} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0}
            aria-label={`Loss per epoch, ${n} epochs. Final training loss ${last.train_loss.toFixed(4)}.`}
            onPointerMove={onMove} onPointerLeave={clear} onKeyDown={this.onKey} onBlur={clear}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
                <text x={L - 8} y={y(t)} className="tick" textAnchor="end" dominantBaseline="middle">{t}</text>
              </g>
            ))}
            <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
            {xTicks.map((i) => (
              <text key={i} x={x(i)} y={H - 8} className="tick" textAnchor="middle">{history[i].epoch}</text>
            ))}
            <path d={path((h) => h.train_loss)} className="line" stroke="var(--s1)" />
            {hasVal && <path d={path((h) => h.val_loss)} className="line" stroke="var(--s2)" />}
            <circle cx={x(n - 1)} cy={y(last.train_loss)} r={4} fill="var(--s1)" className="ring" />
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="crosshair" />}
          </svg>
          {point && hover !== null && (
            <div className="tooltip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
              <div className="tt-title">Epoch {point.epoch}</div>
              <div className="tt-row"><span className="key-line" style={{ background: "var(--s1)" }} /><b>{point.train_loss.toFixed(4)}</b><span>training</span></div>
              {point.val_loss !== null && (
                <div className="tt-row"><span className="key-line" style={{ background: "var(--s2)" }} /><b>{point.val_loss.toFixed(4)}</b><span>validation</span></div>
              )}
            </div>
          )}
        </div>
      </figure>
    );
  }
}

// ---------------------------------------------------------------------- timeline
export class TimelineChart extends Component<{ timeline: Timeline }, HoverState> {
  state: HoverState = { hover: null };
  private svg = createRef<SVGSVGElement>();

  private onKey = (e: KeyboardEvent) => {
    const n = this.props.timeline.bins;
    this.setState((s) => {
      const next = stepHover(e.key, s.hover, n);
      return next === undefined ? null : { hover: next };
    });
  };

  render() {
    const { timeline } = this.props;
    const { hover } = this.state;
    const n = timeline.bins;
    const W = 720, L = 74, R = 8, rowH = 22, gap = 10, top = 6;
    const plotW = W - L - R;
    const H = top + rowH * 2 + gap + 28;
    const rows = [
      { label: "Actual", values: timeline.true, y: top },
      { label: "Predicted", values: timeline.pred, y: top + rowH + gap },
    ];
    const onMove = (e: PointerEvent<SVGSVGElement>) => {
      const f = (fraction(e, this.svg.current) * W - L) / plotW;
      this.setState({ hover: f < 0 || f > 1 ? null : Math.min(n - 1, Math.floor(f * n)) });
    };
    const clear = () => this.setState({ hover: null });
    const cellX = (i: number) => L + (i / n) * plotW;
    const cellSize = timeline.unit === "second"
      ? `${timeline.points_per_bin} s per cell`
      : `${timeline.points_per_bin} windows per cell`;
    const summary = `Actual versus predicted class over the test set; ${rows
      .map((r) => `${r.label}: ${r.values.filter((v) => v === 2).length} ictal and ${r.values.filter((v) => v === 1).length} pre-ictal cells`)
      .join("; ")}.`;

    return (
      <figure className="chart-figure">
        <Legend items={CLASSES} />
        <div className="chart-wrap">
          <svg ref={this.svg} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={summary}
            onPointerMove={onMove} onPointerLeave={clear} onKeyDown={this.onKey} onBlur={clear}>
            {rows.map((row) => (
              <g key={row.label}>
                <text x={L - 10} y={row.y + rowH / 2} className="tick" textAnchor="end" dominantBaseline="middle">{row.label}</text>
                {runs(row.values).map(([cls, start, len]) => (
                  <rect key={start} x={cellX(start)} y={row.y} height={rowH} rx={cls === 0 ? 0 : 2}
                    width={Math.max((len / n) * plotW, cls === 0 ? 0 : 2.5)} fill={CLASSES[cls].color} />
                ))}
              </g>
            ))}
            {[0, 0.25, 0.5, 0.75].map((f) => (
              <text key={f} x={L + f * plotW} y={H - 8} className="tick" textAnchor={f === 0 ? "start" : "middle"}>
                {timelinePosition(timeline, Math.floor(f * n))}
              </text>
            ))}
            <text x={W - R} y={H - 8} className="tick" textAnchor="end">{timelinePosition(timeline, n - 1)}</text>
            {hover !== null && (
              <rect x={cellX(hover)} y={top - 3} width={Math.max(plotW / n, 1.5)} height={rowH * 2 + gap + 6}
                className="crosshair-band" />
            )}
          </svg>
          {hover !== null && (
            <div className="tooltip" style={{ left: `${(cellX(hover) / W) * 100}%` }} role="status">
              <div className="tt-title">{timelinePosition(timeline, hover)}</div>
              {rows.map((r) => (
                <div className="tt-row" key={r.label}>
                  <span className="key-box" style={{ background: CLASSES[r.values[hover]].color }} />
                  <b>{CLASSES[r.values[hover]].name}</b><span>{r.label.toLowerCase()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <figcaption>Each cell shows the most severe class it contains ({cellSize}), so short events stay visible.</figcaption>
      </figure>
    );
  }
}
