import { describe, expect, it } from "vitest";
import { legacyRunHash, parseRoute, routeHref } from "./router";

describe("parseRoute", () => {
  it("riconosce le pagine", () => {
    expect(parseRoute("#/train")).toEqual({ page: "train", runId: null });
    expect(parseRoute("#/data")).toEqual({ page: "data", runId: null });
    expect(parseRoute("#/history/")).toEqual({ page: "history", runId: null });
  });

  it("torna all'overview per hash vuoti o sconosciuti", () => {
    expect(parseRoute("")).toEqual({ page: "overview", runId: null });
    expect(parseRoute("#/")).toEqual({ page: "overview", runId: null });
    expect(parseRoute("#/nope")).toEqual({ page: "overview", runId: null });
  });

  it("legge l'id di una run solo per results", () => {
    expect(parseRoute("#/results/12")).toEqual({ page: "results", runId: 12 });
    expect(parseRoute("#/results")).toEqual({ page: "results", runId: null });
    expect(parseRoute("#/results/abc")).toEqual({ page: "results", runId: null });
    expect(parseRoute("#/results/-3")).toEqual({ page: "results", runId: null });
    expect(parseRoute("#/train/12").runId).toBeNull();
  });
});

describe("routeHref", () => {
  it("costruisce gli hash", () => {
    expect(routeHref("overview")).toBe("#/");
    expect(routeHref("test")).toBe("#/test");
    expect(routeHref("results")).toBe("#/results");
    expect(routeHref("results", 7)).toBe("#/results/7");
    expect(parseRoute(routeHref("results", 7)).runId).toBe(7);
  });
});

describe("legacyRunHash", () => {
  it("converte ?run=N in un hash", () => {
    expect(legacyRunHash("?run=12", "")).toBe("#/results/12");
  });
  it("ignora query non valide o hash gia' presente", () => {
    expect(legacyRunHash("?run=0", "")).toBeNull();
    expect(legacyRunHash("?run=x", "")).toBeNull();
    expect(legacyRunHash("", "")).toBeNull();
    expect(legacyRunHash("?run=12", "#/train")).toBeNull();
  });
});
