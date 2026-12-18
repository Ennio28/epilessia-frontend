import type { LayerSpec, Network, SavedNetwork } from "./api";
import { NETWORK_LABEL } from "./format";

/** Classi di uscita: interictale, pre-ictale, ictale (stesso ordine di `NetworkDiagram` e dei grafici). */
export const CLASS_COUNT = 3;
/** Larghezza (campioni di tempo) della finestra della CNN. */
const WINDOW = 29;

// ------------------------------------------------------------------ costruzione dei layer
/** Dimensioni da cui si ricostruiscono i layer quando il backend non li descrive. */
interface Dims {
  inputs: number;
  outputs?: number;
  seq?: number;
  hidden?: number;
  delays?: number[];
  maps?: number;
  kernel?: number;
  pool?: number;
  window?: number;
  enc1?: number;
  enc2?: number;
}

/** Layer di una rete con le dimensioni date; i parametri seguono le formule dei modelli del backend. */
function buildLayers(network: Network, d: Dims): LayerSpec[] {
  const n = d.inputs;
  const out = d.outputs ?? CLASS_COUNT;
  switch (network) {
    case "multilayer": {
      const h = d.hidden ?? 25;
      return [
        { kind: "input", label: "Input", units: n, shape: [n], params: 0 },
        { kind: "dense", label: "Hidden", units: h, activation: "sigmoid", params: n * h + h },
        { kind: "output", label: "Output", units: out, activation: "linear", params: h * out + out },
      ];
    }
    case "delays": {
      const h = d.hidden ?? 10;
      const delays = d.delays ?? [1, 2];
      return [
        { kind: "input", label: "Input", units: n, shape: [n], params: 0 },
        { kind: "recurrent", label: "Recurrent", units: h, activation: "sigmoid", delays,
          params: n * h + h + delays.length * h * h },
        { kind: "output", label: "Output", units: out, activation: "linear", params: h * out + out },
      ];
    }
    case "cnn": {
      const maps = d.maps ?? 20, k = d.kernel ?? 5, pool = d.pool ?? 2, win = d.window ?? WINDOW;
      const cw = Math.max(1, n - k + 1), ch = Math.max(1, win - k + 1);
      const pw = Math.max(1, Math.floor(cw / pool)), ph = Math.max(1, Math.floor(ch / pool));
      const flat = maps * pw * ph;
      return [
        { kind: "input", label: "Window", units: n, shape: [1, n, win], params: 0 },
        { kind: "conv", label: `Conv ${k}×${k}`, units: maps, shape: [maps, cw, ch], activation: "ReLU", params: maps * k * k + maps },
        { kind: "pool", label: `Max-pool ${pool}`, units: maps, shape: [maps, pw, ph], params: 0 },
        { kind: "flatten", label: "Flatten", units: flat, params: 0 },
        { kind: "output", label: "Output", units: out, params: flat * out + out },
      ];
    }
    case "lstm": {
      const h = d.hidden ?? 75, seq = d.seq ?? 1;
      return [
        { kind: "input", label: "Sequence", units: n, shape: [seq, n], params: 0 },
        { kind: "lstm", label: "LSTM", units: h, steps: seq, params: 4 * h * (n + h) + 8 * h },
        { kind: "output", label: "Output", units: out, params: h * out + out },
      ];
    }
    case "autoencoder": {
      const e1 = d.enc1 ?? 25, e2 = d.enc2 ?? 25;
      return [
        { kind: "input", label: "Input", units: n, shape: [n], params: 0 },
        { kind: "encoder", label: "Encoder 1", units: e1, activation: "sigmoid", params: n * e1 + e1 + e1 * n + n, decoderParams: e1 * n + n },
        { kind: "encoder", label: "Encoder 2", units: e2, activation: "sigmoid", params: e1 * e2 + e2 + e2 * e1 + e1, decoderParams: e2 * e1 + e1 },
        { kind: "output", label: "Softmax", units: out, activation: "softmax", params: e2 * out + out },
      ];
    }
  }
}

const int = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const valid = (...v: number[]) => v.every((x) => Number.isInteger(x) && x > 0);

/**
 * Ricostruisce i layer dal testo di `architecture` (formato del backend, frecce U+2192 e × U+00D7).
 * Restituisce null se il testo non e' riconosciuto per quella rete.
 */
export function parseArchitecture(network: Network, text: string): LayerSpec[] | null {
  const t = text.replace(/\s+/g, " ").trim();
  let m: RegExpMatchArray | null;
  switch (network) {
    case "multilayer": {
      m = t.match(/^(\d+) → (\d+) sigmoid → (\d+) linear/);
      if (!m) return null;
      const [inputs, hidden, outputs] = [int(m[1]), int(m[2]), int(m[3])];
      return valid(inputs, hidden, outputs) ? buildLayers(network, { inputs, hidden, outputs }) : null;
    }
    case "delays": {
      m = t.match(/^(\d+) → (\d+) sigmoid, recurrent with delays (\d+):(\d+) → (\d+) linear/);
      if (!m) return null;
      const [inputs, hidden, from, to, outputs] = [int(m[1]), int(m[2]), int(m[3]), int(m[4]), int(m[5])];
      if (!valid(inputs, hidden, from, to, outputs) || to < from) return null;
      const delays = Array.from({ length: to - from + 1 }, (_, i) => from + i);
      return buildLayers(network, { inputs, hidden, delays, outputs });
    }
    case "cnn": {
      m = t.match(/^1×(\d+)×(\d+) window → conv (\d+)×(\d+) ×(\d+) \+ ReLU → max-pool (\d+) → (\d+)/);
      if (!m) return null;
      const [inputs, window, k, k2, maps, pool, outputs] = m.slice(1).map(int);
      if (!valid(inputs, window, k, maps, pool, outputs) || k !== k2) return null;
      return buildLayers(network, { inputs, window, kernel: k, maps, pool, outputs });
    }
    case "lstm": {
      m = t.match(/^(\d+)×(\d+) sequence → LSTM (\d+) → (\d+)/);
      if (!m) return null;
      const [seq, inputs, hidden, outputs] = [int(m[1]), int(m[2]), int(m[3]), int(m[4])];
      return valid(seq, inputs, hidden, outputs) ? buildLayers(network, { inputs, seq, hidden, outputs }) : null;
    }
    case "autoencoder": {
      m = t.match(/^(\d+) → sparse AE (\d+) → sparse AE (\d+) → softmax (\d+)/);
      if (!m) return null;
      const [inputs, enc1, enc2, outputs] = [int(m[1]), int(m[2]), int(m[3]), int(m[4])];
      return valid(inputs, enc1, enc2, outputs) ? buildLayers(network, { inputs, enc1, enc2, outputs }) : null;
    }
  }
}

/**
 * Layer da disegnare: quelli del backend se ci sono, altrimenti quelli ricavati dal testo,
 * altrimenti le costanti della rete (con `enc1`/`enc2` solo per l'autoencoder).
 */
export function layersOf(n: SavedNetwork): LayerSpec[] {
  if (n.layers && n.layers.length > 0) return n.layers;
  const parsed = parseArchitecture(n.network, n.architecture);
  if (parsed) return parsed;
  const inputs = Math.max(1, n.inputs);
  if (n.network === "autoencoder") return buildLayers(n.network, { inputs, enc1: n.meta.enc1, enc2: n.meta.enc2 });
  if (n.network === "lstm") return buildLayers(n.network, { inputs, seq: n.meta.seq_len });
  return buildLayers(n.network, { inputs });
}

/** Parametri di un layer. Come nel backend, `params` di un encoder include gia' il suo decoder (`decoderParams` ne e' solo la parte). */
export function layerParams(l: LayerSpec): number {
  return l.params ?? 0;
}

/** True se i parametri per layer sono noti e la loro somma coincide con quelli della rete. */
export function paramsConsistent(n: SavedNetwork, layers: LayerSpec[]): boolean {
  return layers.every((l) => l.params !== undefined) && layers.reduce((a, l) => a + layerParams(l), 0) === n.parameters;
}

/** Testo breve di un layer ("25 sigmoid", "3 outputs"), per le etichette ARIA. */
export function describeLayer(l: LayerSpec): string {
  switch (l.kind) {
    case "input": return l.shape && l.shape.length > 1 ? `input ${l.shape.join("×")}` : `${l.units} inputs`;
    case "dense": return `${l.units} ${l.activation ?? "hidden"}`;
    case "recurrent": return `${l.units} ${l.activation ?? ""} recurrent`.replace("  ", " ");
    case "lstm": return `LSTM ${l.units}${l.steps && l.steps > 1 ? ` over ${l.steps} steps` : ""}`;
    case "conv": return `${l.units} conv maps`;
    case "pool": return "pooling";
    case "flatten": return `flatten ${l.units}`;
    case "encoder": return `encoder ${l.units}`;
    case "output": return `${l.units} outputs`;
  }
}

/** Riassunto per `aria-label`: "Multilayer: 87 inputs, 25 sigmoid, 3 outputs; 2,278 parameters". */
export function summarize(n: SavedNetwork, layers: LayerSpec[]): string {
  return `${NETWORK_LABEL[n.network]}: ${layers.map(describeLayer).join(", ")}; ${n.parameters.toLocaleString("en-US")} parameters`;
}

// ------------------------------------------------------------------ layout
export interface LayoutOptions {
  /** Neuroni disegnati al massimo per layer (oltre: primi, "⋮ +N", ultimi). */
  maxNodes?: number;
  /** Archi singoli al massimo: oltre si disegna una banda per ogni coppia di layer. */
  maxEdges?: number;
  compact?: boolean;
}

export interface DiagramNode {
  id: string;
  layer: number;
  /** Indice dell'unita' nel layer; -1 per il segnaposto "⋮ +N". */
  index: number;
  x: number;
  y: number;
  r: number;
  /** Testo del segnaposto. */
  ellipsis?: string;
  /** 0 interictale, 1 pre-ictale, 2 ictale: solo per i neuroni di uscita. */
  classIndex?: number;
}

export interface DiagramEdge { id: string; x1: number; y1: number; x2: number; y2: number }

export interface DiagramBand {
  id: string;
  fromLayer: number;
  toLayer: number;
  points: [number, number][];
}

export interface DiagramColumn {
  layer: number;
  x: number;
  top: number;
  bottom: number;
  halfWidth: number;
  shape: "neurons" | "maps" | "block";
  title: string;
  subtitle: string;
  /** Unita' non disegnate (neuroni nascosti dal "⋮"). */
  hidden: number;
  /** Testo dell'anello ricorrente ("z⁻¹, z⁻²", "×30"), se la rete ne ha uno. */
  ring?: string;
  /** Quante mappe sovrapposte disegnare (solo `maps`). */
  stack: number;
}

export interface DiagramLayout {
  columns: DiagramColumn[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  bands: DiagramBand[];
  width: number;
  height: number;
  /** Almeno un layer e' stato abbreviato. */
  truncated: boolean;
  /** Y della base dell'intestazione (dove iniziano i layer). */
  contentTop: number;
}

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
};
const delayLabel = (d: number) => `z⁻${String(d).split("").map((c) => SUPERSCRIPT[c] ?? c).join("")}`;

function subtitleOf(l: LayerSpec): string {
  switch (l.kind) {
    case "input":
      return l.shape && l.shape.length > 1 ? l.shape.join("×") : `${l.units}`;
    case "conv": case "pool":
      return l.shape && l.shape.length === 3 ? `${l.shape[0]}@${l.shape[1]}×${l.shape[2]}` : `${l.units} maps`;
    case "flatten": return l.units.toLocaleString("en-US");
    case "lstm": return `${l.units} units`;
    default: return l.activation ? `${l.units} · ${l.activation}` : `${l.units}`;
  }
}

/** Disposizione deterministica: stesse entrate, stesse coordinate (nessuna casualita'). */
export function layoutDiagram(layers: LayerSpec[], opts: LayoutOptions = {}): DiagramLayout {
  const { maxNodes = 12, maxEdges = 150, compact = false } = opts;
  const colGap = compact ? 84 : 132;
  const r = compact ? 6 : 9;
  const spacing = compact ? 17 : 26;
  const minSpacing = 2 * r + 2;
  const header = compact ? 22 : 52;
  const padLeft = compact ? 36 : 62;
  const hasClassLabels = !compact && layers.length > 0 && layers[layers.length - 1].kind === "output";
  const padRight = compact ? 24 : hasClassLabels ? 96 : 40;
  const mapSize = compact ? 40 : 64;
  const blockH = compact ? 48 : 76;
  const head = Math.max(1, Math.min(5, Math.floor((maxNodes - 1) / 2)));
  const hourglass = layers.some((l) => l.kind === "encoder");
  const ringRoom = layers.some((l) => l.kind === "recurrent" || l.kind === "lstm") ? (compact ? 14 : 22) : 0;

  // unita' disegnate per layer
  const shapeOf = (l: LayerSpec): DiagramColumn["shape"] =>
    l.kind === "conv" || l.kind === "pool" || (l.kind === "input" && (l.shape?.length ?? 0) === 3) ? "maps"
      : l.kind === "lstm" ? "block" : "neurons";
  const shown = layers.map((l) => {
    if (shapeOf(l) !== "neurons") return { count: 0, abbreviated: false };
    const abbreviated = l.units > maxNodes;
    return { count: abbreviated ? head * 2 + 1 : l.units, abbreviated };
  });

  // altezza di ogni colonna; nell'autoencoder e' proporzionale alle unita' (con un minimo che contiene i neuroni)
  const maxUnits = Math.max(1, ...layers.map((l) => l.units));
  const fullH = (maxNodes <= 0 ? 0 : Math.min(maxNodes, head * 2 + 1)) * spacing;
  const heights = layers.map((l, i) => {
    const shape = shapeOf(l);
    if (shape === "maps") return mapSize;
    if (shape === "block") return blockH;
    const natural = shown[i].count * spacing;
    return hourglass ? Math.max(shown[i].count * minSpacing, Math.max(fullH, 1) * (l.units / maxUnits)) : natural;
  });
  const contentH = Math.max(1, ...heights);
  const contentTop = header + ringRoom;
  const cy = contentTop + contentH / 2;

  const columns: DiagramColumn[] = [];
  const nodes: DiagramNode[] = [];
  layers.forEach((l, i) => {
    const shape = shapeOf(l);
    const x = padLeft + i * colGap;
    const h = heights[i];
    const stack = shape === "maps" && l.kind !== "input" ? Math.min(3, Math.max(1, l.units)) : 1;
    const col: DiagramColumn = {
      layer: i, x, top: cy - h / 2, bottom: cy + h / 2,
      halfWidth: shape === "neurons" ? r : shape === "maps" ? mapSize / 2 + (stack - 1) * 4 : (compact ? 22 : 30),
      shape, title: l.label, subtitle: subtitleOf(l), hidden: 0, stack,
    };
    if (l.kind === "recurrent") col.ring = (l.delays?.length ? l.delays : [1]).map(delayLabel).join(", ");
    if (l.kind === "lstm") col.ring = `×${l.steps ?? 1}`;
    if (shape === "neurons") {
      const count = shown[i].count;
      const step = h / Math.max(1, count);
      const indexes = shown[i].abbreviated
        ? [...Array.from({ length: head }, (_, k) => k), -1, ...Array.from({ length: head }, (_, k) => l.units - head + k)]
        : Array.from({ length: l.units }, (_, k) => k);
      indexes.forEach((index, k) => {
        const node: DiagramNode = { id: `${i}:${index}`, layer: i, index, x, y: col.top + step * (k + 0.5), r };
        if (index === -1) node.ellipsis = `⋮ +${l.units - head * 2}`;
        if (l.kind === "output" && l.units === CLASS_COUNT) node.classIndex = index;
        nodes.push(node);
      });
      col.hidden = shown[i].abbreviated ? l.units - head * 2 : 0;
    }
    columns.push(col);
  });

  // collegamenti: archi singoli tra colonne di neuroni se sono pochi, altrimenti bande
  const real = (layer: number) => nodes.filter((nd) => nd.layer === layer && nd.index !== -1);
  const neuronPair = (i: number) => columns[i].shape === "neurons" && columns[i + 1].shape === "neurons";
  let edgeCount = 0;
  for (let i = 0; i + 1 < columns.length; i++) if (neuronPair(i)) edgeCount += real(i).length * real(i + 1).length;
  const useEdges = edgeCount <= maxEdges;

  const edges: DiagramEdge[] = [];
  const bands: DiagramBand[] = [];
  for (let i = 0; i + 1 < columns.length; i++) {
    const a = columns[i], b = columns[i + 1];
    if (neuronPair(i) && useEdges) {
      for (const from of real(i)) {
        for (const to of real(i + 1)) {
          edges.push({ id: `${from.id}>${to.id}`, x1: from.x + r, y1: from.y, x2: to.x - r, y2: to.y });
        }
      }
    }
    // l'autoencoder ha sempre la banda: e' la sagoma a clessidra
    if (!neuronPair(i) || !useEdges || hourglass) {
      const x1 = a.x + a.halfWidth, x2 = b.x - b.halfWidth;
      bands.push({
        id: `${i}>${i + 1}`, fromLayer: i, toLayer: i + 1,
        points: [[x1, a.top], [x2, b.top], [x2, b.bottom], [x1, a.bottom]],
      });
    }
  }

  const width = padLeft + Math.max(0, layers.length - 1) * colGap + padRight;
  const height = contentTop + contentH + (compact ? 10 : 16);
  return {
    columns, nodes, edges, bands, width, height, contentTop,
    truncated: shown.some((s) => s.abbreviated),
  };
}
