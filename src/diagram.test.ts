import { describe, expect, it } from "vitest";
import type { LayerSpec } from "./api";
import { layerParams, layersOf, layoutDiagram, paramsConsistent, parseArchitecture, summarize } from "./diagram";
import { net } from "./testing";

const A = "→", X = "×";
const sum = (layers: LayerSpec[]) => layers.reduce((a, l) => a + layerParams(l), 0);

// stringhe esatte prodotte dal backend (app/pipeline.py)
const multilayer = (n: number) => `${n} ${A} 25 sigmoid ${A} 3 linear (MSE)`;
const delays = (n: number) => `${n} ${A} 10 sigmoid, recurrent with delays 1:2 ${A} 3 linear (MSE)`;
const cnn = (n: number) => `1${X}${n}${X}29 window ${A} conv 5${X}5 ${X}20 + ReLU ${A} max-pool 2 ${A} 3 (cross-entropy)`;
const lstm = (seq: number, n: number) => `${seq}${X}${n} sequence ${A} LSTM 75 ${A} 3 (cross-entropy)`;
const ae = (n: number, e1: number, e2: number) => `${n} ${A} sparse AE ${e1} ${A} sparse AE ${e2} ${A} softmax 3 (cross-entropy)`;

describe("parseArchitecture", () => {
  it("parses the multilayer string and matches the known parameter count", () => {
    const l = parseArchitecture("multilayer", multilayer(87))!;
    expect(l.map((x) => x.units)).toEqual([87, 25, 3]);
    expect(sum(l)).toBe(2278);
    expect(sum(parseArchitecture("multilayer", multilayer(29))!)).toBe(29 * 25 + 25 + 78);
  });

  it("parses the delays string (recurrent layer with delays 1 and 2)", () => {
    const l = parseArchitecture("delays", delays(29))!;
    expect(l[1].kind).toBe("recurrent");
    expect(l[1].delays).toEqual([1, 2]);
    expect(sum(l)).toBe(533);
  });

  it("parses the CNN string: maps, pooling and the flatten size", () => {
    const l = parseArchitecture("cnn", cnn(29))!;
    expect(l.map((x) => x.kind)).toEqual(["input", "conv", "pool", "flatten", "output"]);
    expect(l[1].shape).toEqual([20, 25, 25]);
    expect(l[2].shape).toEqual([20, 12, 12]);
    expect(l[3].units).toBe(2880);
    expect([layerParams(l[1]), layerParams(l[4])]).toEqual([520, 8643]);
    expect(sum(l)).toBe(520 + 8643);
  });

  it("computes the flatten size for another number of inputs", () => {
    const l = parseArchitecture("cnn", cnn(87))!;
    expect(l[3].units).toBe(20 * Math.floor((87 - 4) / 2) * Math.floor((29 - 4) / 2));
  });

  it("parses the LSTM string, with and without sequences longer than one", () => {
    expect(sum(parseArchitecture("lstm", lstm(1, 29))!)).toBe(32028);
    const l = parseArchitecture("lstm", lstm(30, 29))!;
    expect(l[1].steps).toBe(30);
    expect(l[0].shape).toEqual([30, 29]);
    expect(sum(l)).toBe(32028);
  });

  it("parses the autoencoder string, counting decoders but not drawing them", () => {
    const l = parseArchitecture("autoencoder", ae(29, 20, 10))!;
    expect(l.map((x) => x.units)).toEqual([29, 20, 10, 3]);
    expect(l[1].decoderParams).toBe(20 * 29 + 29);
    expect(l[2].decoderParams).toBe(10 * 20 + 20);
    expect(sum(l)).toBe((29 * 20 + 20) + (20 * 29 + 29) + (20 * 10 + 10) + (10 * 20 + 20) + (10 * 3 + 3));
  });

  it("returns null for unrecognised text or text of another network", () => {
    expect(parseArchitecture("multilayer", "something else")).toBeNull();
    expect(parseArchitecture("multilayer", "")).toBeNull();
    expect(parseArchitecture("lstm", multilayer(29))).toBeNull();
    expect(parseArchitecture("cnn", `1${X}0${X}29 window ${A} conv 5${X}5 ${X}20 + ReLU ${A} max-pool 2 ${A} 3`)).toBeNull();
  });
});

describe("layersOf", () => {
  it("prefers the layers sent by the backend", () => {
    const layers: LayerSpec[] = [{ kind: "input", label: "In", units: 4 }, { kind: "output", label: "Out", units: 3 }];
    expect(layersOf(net("multilayer", { layers, architecture: multilayer(87) }))).toBe(layers);
  });

  it("falls back to the parser, then to the constants", () => {
    const parsed = layersOf(net("multilayer", { architecture: multilayer(87), parameters: 2278, inputs: 87 }));
    expect(parsed.map((l) => l.units)).toEqual([87, 25, 3]);
    const constants = layersOf(net("multilayer", { architecture: "???", inputs: 33 }));
    expect(constants.map((l) => l.units)).toEqual([33, 25, 3]);
  });

  it("uses enc1/enc2 and seq_len from the metadata only where they apply", () => {
    const base = net("autoencoder", { architecture: "?", inputs: 29 });
    const withMeta = layersOf({ ...base, meta: { ...base.meta, enc1: 20, enc2: 10 } });
    expect(withMeta.map((l) => l.units)).toEqual([29, 20, 10, 3]);
    expect(layersOf(base).map((l) => l.units)).toEqual([29, 25, 25, 3]);

    const m = net("multilayer", { architecture: "?" });
    const ignored = layersOf({ ...m, meta: { ...m.meta, enc1: 20, enc2: 10 } });
    expect(ignored).toEqual(layersOf(m));
    const l = net("lstm", { architecture: "?" });
    expect(layersOf({ ...l, meta: { ...l.meta, seq_len: 10 } })[1].steps).toBe(10);
  });
});

describe("paramsConsistent / summarize", () => {
  it("accepts a layer list whose parameters sum to the network total", () => {
    const n = net("multilayer", { architecture: multilayer(87), parameters: 2278 });
    expect(paramsConsistent(n, layersOf(n))).toBe(true);
    expect(paramsConsistent({ ...n, parameters: 2279 }, layersOf(n))).toBe(false);
  });

  it("rejects layers without parameter counts", () => {
    const layers: LayerSpec[] = [{ kind: "input", label: "In", units: 4 }];
    expect(paramsConsistent(net("multilayer", { parameters: 0 }), layers)).toBe(false);
  });

  it("describes the network for screen readers", () => {
    const n = net("multilayer", { architecture: multilayer(87), parameters: 2278 });
    expect(summarize(n, layersOf(n))).toBe("Multilayer: 87 inputs, 25 sigmoid, 3 outputs; 2,278 parameters");
  });
});

describe("layoutDiagram", () => {
  const mlp = (n: number) => parseArchitecture("multilayer", multilayer(n))!;

  it("draws one circle per neuron up to maxNodes and full edges when few", () => {
    const layers = mlp(4).map((l) => (l.kind === "dense" ? { ...l, units: 5 } : l));
    const lay = layoutDiagram(layers);
    expect(lay.nodes.filter((n) => n.layer === 0)).toHaveLength(4);
    expect(lay.nodes.filter((n) => n.layer === 1)).toHaveLength(5);
    expect(lay.edges).toHaveLength(4 * 5 + 5 * 3);
    expect(lay.bands).toHaveLength(0);
    expect(lay.truncated).toBe(false);
  });

  it("shows the first 5, a placeholder and the last 5 above the limit", () => {
    const lay = layoutDiagram(mlp(87));
    const input = lay.nodes.filter((n) => n.layer === 0);
    expect(input).toHaveLength(11);
    expect(input.map((n) => n.index)).toEqual([0, 1, 2, 3, 4, -1, 82, 83, 84, 85, 86]);
    expect(input[5].ellipsis).toBe("⋮ +77");
    expect(lay.columns[0].hidden).toBe(77);
    expect(lay.truncated).toBe(true);
    expect(lay.nodes.filter((n) => n.layer === 1)).toHaveLength(11);
  });

  it("limits the neurons drawn per layer to maxNodes", () => {
    const lay = layoutDiagram(mlp(87), { maxNodes: 8 });
    for (let i = 0; i < 3; i++) expect(lay.nodes.filter((n) => n.layer === i).length).toBeLessThanOrEqual(8);
  });

  it("switches to one band per pair of layers when edges would exceed maxEdges", () => {
    // 10 neuroni disegnati per colonna: 10x10 + 10x3 = 130 archi
    const edges = layoutDiagram(mlp(87), { maxEdges: 150 });
    expect(edges.edges).toHaveLength(130);
    expect(edges.bands).toHaveLength(0);
    const lay = layoutDiagram(mlp(87), { maxEdges: 129 });
    expect(lay.edges).toHaveLength(0);
    expect(lay.bands).toHaveLength(2);
    expect(lay.bands[0].points).toHaveLength(4);
  });

  it("never draws more edges than maxEdges", () => {
    for (const maxEdges of [0, 10, 50, 154, 500]) {
      expect(layoutDiagram(mlp(87), { maxEdges }).edges.length).toBeLessThanOrEqual(maxEdges);
    }
  });

  it("is deterministic", () => {
    expect(layoutDiagram(mlp(87))).toEqual(layoutDiagram(mlp(87)));
  });

  it("puts the class on the three output neurons", () => {
    const out = layoutDiagram(mlp(29)).nodes.filter((n) => n.layer === 2);
    expect(out.map((n) => n.classIndex)).toEqual([0, 1, 2]);
  });

  it("uses a recurrent ring with the delays for the delays network", () => {
    const lay = layoutDiagram(parseArchitecture("delays", delays(29))!);
    expect(lay.columns[1].ring).toBe("z⁻¹, z⁻²");
  });

  it("draws the LSTM as a block with the number of steps, and the CNN as stacked maps", () => {
    const l = layoutDiagram(parseArchitecture("lstm", lstm(30, 29))!);
    expect(l.columns[1].shape).toBe("block");
    expect(l.columns[1].ring).toBe("×30");
    const c = layoutDiagram(parseArchitecture("cnn", cnn(29))!);
    expect(c.columns.map((x) => x.shape)).toEqual(["maps", "maps", "maps", "neurons", "neurons"]);
    expect(c.columns[1].subtitle).toBe("20@25×25");
    expect(c.columns[2].subtitle).toBe("20@12×12");
    expect(c.bands.length).toBeGreaterThanOrEqual(3);
  });

  it("scales the autoencoder column heights with the units and always adds the silhouette bands", () => {
    const lay = layoutDiagram(parseArchitecture("autoencoder", ae(87, 25, 10))!);
    const h = lay.columns.map((c) => c.bottom - c.top);
    expect(h[0]).toBeGreaterThanOrEqual(h[1]);
    expect(h[1]).toBeGreaterThanOrEqual(h[3]);
    expect(lay.bands).toHaveLength(3);
  });

  it("returns a compact layout smaller than the full one", () => {
    const full = layoutDiagram(mlp(29)), compact = layoutDiagram(mlp(29), { compact: true });
    expect(compact.width).toBeLessThan(full.width);
    expect(compact.height).toBeLessThan(full.height);
  });

  it("handles an empty list", () => {
    const lay = layoutDiagram([]);
    expect(lay.nodes).toEqual([]);
    expect(lay.width).toBeGreaterThan(0);
  });
});
