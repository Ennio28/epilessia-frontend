import { describe, expect, it } from "vitest";
import { progressNote, queueNote, trainingNote, validationNote } from "./format";
import { isCustom, parseOptional, sanitizeOptimizer, withField } from "./optimizer";

describe("sanitizeOptimizer", () => {
  it("keeps valid fields and drops everything else", () => {
    expect(sanitizeOptimizer({ weight_decay: 0.01, schedule: "cosine", patience: 8, noise: 0.2, seed: 3, junk: 1 }))
      .toEqual({ weight_decay: 0.01, schedule: "cosine", patience: 8, noise: 0.2, seed: 3 });
  });
  it("clamps values to the backend limits and rounds integers", () => {
    expect(sanitizeOptimizer({ weight_decay: 5, patience: 7.6, noise: -1, seed: -4 }))
      .toEqual({ weight_decay: 1, patience: 8, noise: 0, seed: 0 });
  });
  it("ignores wrong types and non-objects (corrupted localStorage)", () => {
    expect(sanitizeOptimizer({ weight_decay: "0.1", schedule: "linear", patience: NaN })).toEqual({});
    expect(sanitizeOptimizer(null)).toEqual({});
    expect(sanitizeOptimizer("x")).toEqual({});
  });
});

describe("parseOptional / withField", () => {
  it("treats empty or invalid text as 'use the recommended value'", () => {
    expect(parseOptional("")).toBeUndefined();
    expect(parseOptional("  ")).toBeUndefined();
    expect(parseOptional("abc")).toBeUndefined();
    expect(parseOptional("0.05")).toBe(0.05);
    expect(parseOptional("0")).toBe(0);
  });
  it("removes a field when cleared, so the object stays minimal", () => {
    const o = withField({ patience: 5, noise: 0.1 }, "noise", undefined);
    expect(o).toEqual({ patience: 5 });
    expect(isCustom(o)).toBe(true);
    expect(isCustom(withField(o, "patience", undefined))).toBe(false);
  });
  it("clamps an out-of-range value when set", () => {
    expect(withField({}, "noise", 9)).toEqual({ noise: 2 });
  });
});

describe("job notes", () => {
  it("describes the epoch and the validation loss", () => {
    expect(progressNote({ epoch: 12, epochs: 50, val_loss: 0.13912 })).toBe("epoch 12/50 · val loss 0.139");
    expect(progressNote({ epoch: 0, epochs: 0, val_loss: null })).toBe("");
    expect(progressNote({ epoch: 3, epochs: 10 })).toBe("epoch 3/10");
  });
  it("explains the queue only for queued jobs", () => {
    expect(queueNote({ state: "running", queue_position: 0 })).toBe("");
    expect(queueNote({ state: "queued", queue_position: 1 })).toMatch(/previous training/);
    expect(queueNote({ state: "queued", queue_position: 3 })).toMatch(/position 3/);
  });
});

describe("trainingNote", () => {
  const base = { epochs_requested: 50, epochs_run: 50, best_epoch: 20, early_stopped: false };
  it("is null without data", () => {
    expect(trainingNote(undefined)).toBeNull();
    expect(trainingNote({ ...base, best_epoch: null })).toBeNull();
  });
  it("reports early stopping", () => {
    expect(trainingNote({ ...base, epochs_run: 18, best_epoch: 10, early_stopped: true }))
      .toBe("Stopped early after 18 of 50 epochs. Kept epoch 10 (best on validation).");
  });
  it("suggests more epochs when the last one was the best", () => {
    expect(trainingNote({ ...base, best_epoch: 50 })).toMatch(/more epochs may help/);
  });
  it("suggests fewer epochs when the best came very early", () => {
    expect(trainingNote({ ...base, best_epoch: 3 })).toMatch(/overfits early/);
  });
  it("stays plain otherwise", () => {
    expect(trainingNote(base)).toBe("Kept epoch 20 (best on validation) of 50.");
  });
});

describe("validationNote", () => {
  const test = (p: number | null, i: number | null) => ({ preictal: { auc: p }, ictal: { auc: i } });
  it("is null without validation data", () => {
    expect(validationNote(undefined, test(0.5, 0.9))).toBeNull();
    expect(validationNote({ preictal_auc: null, ictal_auc: null }, test(0.5, 0.9))).toBeNull();
  });
  it("flags a large validation-to-test drop", () => {
    const n = validationNote({ preictal_auc: 0.8, ictal_auc: 0.95 }, test(0.5, 0.93))!;
    expect(n.drop).toBe(true);
    expect(n.text).toContain("pre-ictal 0.80 → 0.50");
  });
  it("does not flag small differences or a missing test AUC", () => {
    expect(validationNote({ preictal_auc: 0.6, ictal_auc: 0.9 }, test(0.55, 0.88))!.drop).toBe(false);
    expect(validationNote({ preictal_auc: 0.9, ictal_auc: null }, test(null, null))!.drop).toBe(false);
  });
});
