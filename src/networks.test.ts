import { describe, expect, it } from "vitest";
import type { Network, SavedNetwork } from "./api";
import {
  DEFAULT_FILTERS, dayEndMs, dayStartMs, diffSettings, filterNetworks, filtersActive, inDateRange,
  resultOf, sanitizeNetworksFilters, sortNetworks, versionDeltas, versionKey, type NetworksFilters,
} from "./networks";
import { brief, net } from "./testing";

const F = (over: Partial<NetworksFilters> = {}): NetworksFilters => ({
  ...DEFAULT_FILTERS, networks: [...DEFAULT_FILTERS.networks], scope: "all", ...over,
});
const at = (iso: string, over: Partial<SavedNetwork> = {}, network: Network = "multilayer") => {
  const base = net(network, over);
  return { ...base, meta: { ...base.meta, trained_at: iso } };
};

describe("versionKey / resultOf", () => {
  it("uses the version when present and the date otherwise", () => {
    expect(versionKey(net("cnn", { version: "v2" }))).toBe("synthetic/cnn/v2");
    expect(versionKey(net("cnn"))).toBe("synthetic/cnn/2026-01-01T00:00:00+00:00");
  });
  it("prefers the training result over the test result", () => {
    const t = brief({ id: 1 }), e = brief({ id: 2 });
    expect(resultOf(net("cnn", { train_run: t, test_run: e }))).toBe(t);
    expect(resultOf(net("cnn", { train_run: null, test_run: e }))).toBe(e);
    expect(resultOf(net("cnn", { train_run: null, test_run: null }))).toBeNull();
  });
});

describe("sanitizeNetworksFilters", () => {
  it("returns the defaults for null, strings and arrays", () => {
    for (const raw of [null, undefined, "x", 5, [], true]) expect(sanitizeNetworksFilters(raw)).toEqual(DEFAULT_FILTERS);
  });
  it("returns the defaults for an old shape", () => {
    expect(sanitizeNetworksFilters({ allDatasets: true })).toEqual(DEFAULT_FILTERS);
  });
  it("replaces wrong types field by field and keeps the valid ones", () => {
    const f = sanitizeNetworksFilters({
      scope: "id", datasetId: "p1", networks: ["cnn", "nope", 3], from: "2026-02-30", to: "2026-03-01",
      minPreAuc: "0.7", minIctAuc: 0.6, hideLegacy: "yes", hideNoResults: true,
    });
    expect(f).toEqual({
      scope: "id", datasetId: "p1", networks: ["cnn"], from: "", to: "2026-03-01",
      minPreAuc: null, minIctAuc: 0.6, hideLegacy: false, hideNoResults: true,
    });
  });
  it("does not accept a dataset scope without a dataset, nor an out-of-range AUC", () => {
    expect(sanitizeNetworksFilters({ scope: "id", datasetId: "" }).scope).toBe("current");
    expect(sanitizeNetworksFilters({ minPreAuc: 1.5 }).minPreAuc).toBeNull();
  });
  it("round-trips its own output", () => {
    const f = F({ scope: "id", datasetId: "x", from: "2026-01-02", minPreAuc: 0.5 });
    expect(sanitizeNetworksFilters(JSON.parse(JSON.stringify(f)))).toEqual(f);
  });
});

describe("dates", () => {
  it("treats the filter days as local days with inclusive limits", () => {
    const iso = new Date(2026, 5, 10, 23, 30).toISOString(); // 10 giugno, 23:30 locali
    expect(inDateRange(iso, dayStartMs("2026-06-10"), dayEndMs("2026-06-10"))).toBe(true);
    expect(inDateRange(iso, dayStartMs("2026-06-11"), null)).toBe(false);
    expect(inDateRange(iso, null, dayEndMs("2026-06-09"))).toBe(false);
    expect(inDateRange(iso, null, null)).toBe(true);
  });
  it("includes the first and the last millisecond of the day", () => {
    const from = dayStartMs("2026-06-10"), to = dayEndMs("2026-06-10");
    expect(inDateRange(new Date(from).toISOString(), from, to)).toBe(true);
    expect(inDateRange(new Date(to).toISOString(), from, to)).toBe(true);
    expect(inDateRange(new Date(to + 1).toISOString(), from, to)).toBe(false);
    expect(inDateRange(new Date(from - 1).toISOString(), from, to)).toBe(false);
  });
  it("reads a timestamp without time zone as UTC", () => {
    expect(inDateRange("2026-06-10T12:00:00", Date.UTC(2026, 5, 10, 12), Date.UTC(2026, 5, 10, 12))).toBe(true);
  });
  it("rejects impossible days", () => {
    expect(dayStartMs("2026-02-31")).toBeNaN();
    expect(dayStartMs("nope")).toBeNaN();
  });
});

describe("filterNetworks", () => {
  const items = [
    net("multilayer", { dataset: "a", legacy: true }),
    net("cnn", { dataset: "a", train_run: brief({ preAuc: 0.9, ictAuc: null }) }),
    net("lstm", { dataset: "b", train_run: null, test_run: null }),
    at(new Date(2026, 2, 15, 12).toISOString(), { dataset: "b" }, "delays"),
  ];

  it("filters by dataset scope: current, a given id, all", () => {
    expect(filterNetworks(items, F({ scope: "current" }), "a").map((n) => n.network)).toEqual(["multilayer", "cnn"]);
    expect(filterNetworks(items, F({ scope: "id", datasetId: "b" }), "a").map((n) => n.network)).toEqual(["lstm", "delays"]);
    expect(filterNetworks(items, F(), "a")).toHaveLength(4);
  });
  it("filters by network", () => {
    expect(filterNetworks(items, F({ networks: ["cnn", "lstm"] }), "a").map((n) => n.network)).toEqual(["cnn", "lstm"]);
    expect(filterNetworks(items, F({ networks: [] }), "a")).toEqual([]);
  });
  it("filters by minimum AUC and drops rows whose AUC is null or missing", () => {
    expect(filterNetworks(items, F({ minPreAuc: 0.85 }), "a").map((n) => n.network)).toEqual(["cnn"]);
    expect(filterNetworks(items, F({ minIctAuc: 0.5 }), "a").map((n) => n.network)).toEqual(["multilayer", "delays"]);
    expect(filterNetworks(items, F({ minIctAuc: 0 }), "a").map((n) => n.network)).not.toContain("cnn");
  });
  it("hides legacy networks and networks without results", () => {
    expect(filterNetworks(items, F({ hideLegacy: true }), "a").map((n) => n.network)).not.toContain("multilayer");
    expect(filterNetworks(items, F({ hideNoResults: true }), "a").map((n) => n.network)).not.toContain("lstm");
  });
  it("filters by date range", () => {
    const f = F({ from: "2026-03-01", to: "2026-03-31" });
    expect(filterNetworks(items, f, "a").map((n) => n.network)).toEqual(["delays"]);
  });
  it("combines filters", () => {
    const f = F({ scope: "current", networks: ["multilayer", "cnn"], minPreAuc: 0.5, hideLegacy: true });
    expect(filterNetworks(items, f, "a").map((n) => n.network)).toEqual(["cnn"]);
  });
  it("reports whether any filter is active", () => {
    expect(filtersActive(DEFAULT_FILTERS)).toBe(false);
    expect(filtersActive(F({ scope: "current" }))).toBe(false);
    expect(filtersActive(F({ scope: "current", hideLegacy: true }))).toBe(true);
    expect(filtersActive(F({ scope: "current", networks: ["cnn"] }))).toBe(true);
  });
});

describe("sortNetworks", () => {
  const a = net("multilayer", { parameters: 30 });
  const b = net("cnn", { parameters: 10, train_run: brief({ preAuc: null }) });
  const c = net("lstm", { parameters: 20, train_run: brief({ preAuc: 0.7 }) });
  const d = net("delays", { parameters: 20, train_run: brief({ preAuc: 0.7 }) });

  it("sorts numbers in both directions", () => {
    expect(sortNetworks([a, b, c], { key: "params", dir: "asc" })).toEqual([b, c, a]);
    expect(sortNetworks([a, b, c], { key: "params", dir: "desc" })).toEqual([a, c, b]);
  });
  it("keeps null values at the bottom in both directions", () => {
    const last = (list: SavedNetwork[]) => list[list.length - 1];
    expect(last(sortNetworks([b, a, c], { key: "preAuc", dir: "asc" }))).toBe(b);
    expect(last(sortNetworks([b, a, c], { key: "preAuc", dir: "desc" }))).toBe(b);
  });
  it("is stable on ties and does not mutate the input", () => {
    const input = [c, d, a];
    expect(sortNetworks(input, { key: "params", dir: "asc" })).toEqual([c, d, a]);
    expect(sortNetworks(input, { key: "params", dir: "desc" })).toEqual([a, c, d]);
    expect(input).toEqual([c, d, a]);
  });
  it("sorts text", () => {
    expect(sortNetworks([c, a, b], { key: "network", dir: "asc" }).map((n) => n.network)).toEqual(["cnn", "lstm", "multilayer"]);
  });
  it("sorts by training date", () => {
    const old = at("2025-01-01T00:00:00+00:00"), recent = at("2026-01-01T00:00:00+00:00");
    expect(sortNetworks([old, recent], { key: "trained", dir: "desc" })).toEqual([recent, old]);
  });
});

describe("versionDeltas", () => {
  const v1 = at("2026-01-01T00:00:00+00:00", { version: "v1", train_run: brief({ preAuc: 0.7, ictAuc: 0.8 }) });
  const v2 = at("2026-02-01T00:00:00+00:00", { version: "v2", train_run: brief({ preAuc: 0.75, ictAuc: 0.78 }) });
  const v3 = at("2026-03-01T00:00:00+00:00", { version: "v3", train_run: brief({ preAuc: 0.8, ictAuc: 0.9 }) });
  const other = at("2026-01-15T00:00:00+00:00", { version: "v1", dataset: "other" });

  it("compares each version with the previous one of the same pair, whatever the list order", () => {
    const d = versionDeltas([v3, other, v1, v2]);
    expect(d.has(versionKey(v1))).toBe(false);
    expect(d.has(versionKey(other))).toBe(false);
    expect(d.get(versionKey(v2))!.previous).toBe(v1);
    expect(d.get(versionKey(v2))!.preAuc).toBeCloseTo(0.05);
    expect(d.get(versionKey(v2))!.ictAuc).toBeCloseTo(-0.02);
    expect(d.get(versionKey(v3))!.previous).toBe(v2);
  });

  it("does not depend on filters: it is computed on the whole list", () => {
    const all = [v1, v2, v3];
    const shown = filterNetworks(all, F({ minPreAuc: 0.78 }), "synthetic");
    expect(shown).toEqual([v3]);
    expect(versionDeltas(all).get(versionKey(v3))!.previous).toBe(v2);
    // calcolato solo sulla lista filtrata, v3 non avrebbe un precedente
    expect(versionDeltas(shown).has(versionKey(v3))).toBe(false);
  });

  it("flags different split, classification and legacy-vs-current as not comparable", () => {
    const base = at("2026-01-01T00:00:00+00:00", { version: "a" });
    const next = (over: Partial<SavedNetwork>) =>
      versionDeltas([base, at("2026-02-01T00:00:00+00:00", { version: "b", ...over })]).get("synthetic/multilayer/b")!;
    expect(next({}).comparable).toBe(true);

    const bySeizures = { ...base, meta: { ...base.meta, split: "seizures" as const } };
    const timeSplit = at("2026-02-01T00:00:00+00:00", { version: "b" });
    const d = versionDeltas([bySeizures, { ...timeSplit, meta: { ...timeSplit.meta, split: "time" as const } }])
      .get("synthetic/multilayer/b")!;
    expect(d.comparable).toBe(false);
    expect(d.reasons[0]).toMatch(/split/);

    const grp = next({ train_run: brief({ classification: "group" }) });
    expect(grp.comparable).toBe(false);
    expect(grp.reasons.join()).toMatch(/classification/);

    const legacy = next({ legacy: true });
    expect(legacy.comparable).toBe(false);
    expect(legacy.reasons.join()).toMatch(/legacy/);
  });

  it("leaves the delta null when a result is missing", () => {
    const d = versionDeltas([v1, at("2026-02-01T00:00:00+00:00", { version: "v2", train_run: null })])
      .get("synthetic/multilayer/v2")!;
    expect(d.preAuc).toBeNull();
    expect(d.ictFa).toBeNull();
  });

  it("works without versions (simple mode): networks of different pairs have no deltas", () => {
    expect(versionDeltas([net("cnn"), net("lstm")]).size).toBe(0);
  });
});

describe("diffSettings", () => {
  it("marks the settings that differ", () => {
    const a = net("multilayer", { parameters: 2278 });
    const b = { ...net("multilayer", { parameters: 2278 }), legacy: true };
    b.meta = { ...b.meta, epochs: 100 };
    const rows = diffSettings(a, b);
    const row = (label: string) => rows.find((r) => r.label === label)!;
    expect(row("Epochs")).toMatchObject({ a: "50", b: "100", differs: true });
    expect(row("Preprocessing").differs).toBe(true);
    expect(row("Balanced").differs).toBe(false);
    expect(row("Parameters").a).toBe("2,278");
  });
  it("shows a dash for settings that do not apply to one of the networks", () => {
    const a = net("autoencoder");
    a.meta = { ...a.meta, enc1: 20, enc2: 10 };
    const rows = diffSettings(a, net("cnn"));
    expect(rows.find((r) => r.label === "Encoders")).toMatchObject({ a: "20 → 10", b: "–", differs: true });
    expect(rows.find((r) => r.label === "Temporal context")!.b).toBe("–");
    expect(rows.find((r) => r.label === "Sequence length")).toBeUndefined();
  });
});
