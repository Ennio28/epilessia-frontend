import { describe, expect, it } from "vitest";
import type { RunSummary } from "./api";
import { crossComparison, testTargets } from "./compare";

let id = 100;
/** Run di test (id decrescenti: lo storico arriva dal piu' recente). */
const run = (dataset: string, network: RunSummary["network"], pre: number | null, ict: number | null,
  model_dataset: string | null = null, action: RunSummary["action"] = "test"): RunSummary => ({
  id: id--, created_at: "2026-12-20T10:00:00+00:00", action, dataset, network, balance: false, specification: "none",
  classification: "point", epochs: 10, duration_s: 1, pre_sensitivity: 0.5, pre_specificity: 0.5, ict_sensitivity: 0.5,
  ict_specificity: 0.5, pre_auc: pre, ict_auc: ict, model_dataset,
});

describe("crossComparison", () => {
  it("puts the training dataset first and computes AUC differences against it", () => {
    const runs = [
      run("63502", "lstm", 0.5, 0.8, "54802"),
      run("44202", "lstm", 0.55, 0.9, "54802"),
      run("54802", "lstm", 0.6, 0.95),
    ];
    const rows = crossComparison(runs, "54802").get("lstm")!;
    expect(rows.map((r) => [r.dataset, r.own])).toEqual([["54802", true], ["44202", false], ["63502", false]]);
    expect(rows[1].dPreAuc).toBeCloseTo(-0.05);
    expect(rows[2].dIctAuc).toBeCloseTo(-0.15);
    expect(rows[0].dPreAuc).toBeNull();
  });

  it("keeps only the latest test per network and dataset", () => {
    const runs = [run("44202", "cnn", 0.7, 0.9, "54802"), run("44202", "cnn", 0.3, 0.3, "54802"), run("54802", "cnn", 0.6, 0.9)];
    const rows = crossComparison(runs, "54802").get("cnn")!;
    expect(rows.find((r) => r.dataset === "44202")!.run.pre_auc).toBe(0.7);
  });

  it("ignores trainings, other models' tests and tests of networks trained elsewhere", () => {
    const runs = [
      run("44202", "lstm", 0.5, 0.5, "63502"),                 // rete di un altro dataset
      run("54802", "lstm", 0.6, 0.9, null, "train"),           // training
      run("44202", "lstm", 0.4, 0.4),                          // rete addestrata su 44202, non su 54802
      run("54802", "lstm", 0.6, 0.9),
    ];
    expect(crossComparison(runs, "54802").size).toBe(0);
  });

  it("shows a network tested only on another dataset, without differences", () => {
    const rows = crossComparison([run("44202", "multilayer", 0.5, 0.9, "54802")], "54802").get("multilayer")!;
    expect(rows).toHaveLength(1);
    expect(rows[0].own).toBe(false);
    expect(rows[0].dPreAuc).toBeNull();
  });

  it("leaves a difference empty when an AUC is missing", () => {
    const rows = crossComparison([run("44202", "lstm", null, 0.9, "54802"), run("54802", "lstm", 0.6, 0.95)], "54802").get("lstm")!;
    expect(rows[1].dPreAuc).toBeNull();
    expect(rows[1].dIctAuc).toBeCloseTo(-0.05);
  });
});

describe("testTargets", () => {
  const ds = [
    { id: "synthetic", source: "synthetic" }, { id: "54802", source: "file" }, { id: "44202", source: "file" },
    { id: "bad", source: "file", error: "x" }, { id: "all", source: "combined" },
  ];
  it("lists the other readable datasets, never the combined one", () => {
    expect(testTargets(ds, "54802")).toEqual(["synthetic", "44202"]);
  });
  it("lets a network trained on the combined dataset be tested on any patient", () => {
    expect(testTargets(ds, "all")).toEqual(["synthetic", "54802", "44202"]);
  });
});
