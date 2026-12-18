import { describe, expect, it } from "vitest";
import {
  auc, clock, deltaTone, duration, estimateSeconds, insight, niceTicks, pct, perHour, runs, signedDelta, timelinePosition,
} from "./format";

describe("pct", () => {
  it("formats ratios as percentages", () => {
    expect(pct(0.8751)).toBe("87.5%");
    expect(pct(1, 0)).toBe("100%");
    expect(pct(0)).toBe("0.0%");
  });
  it("shows n/a for undefined ratios (empty class)", () => {
    expect(pct(null)).toBe("n/a");
    expect(pct(undefined)).toBe("n/a");
  });
});

describe("duration", () => {
  it("picks a readable unit", () => {
    expect(duration(8.4)).toBe("8s");
    expect(duration(252)).toBe("4m 12s");
    expect(duration(3900)).toBe("1h 05m");
    expect(duration(null)).toBe("–");
  });
});

describe("clock / timelinePosition", () => {
  it("formats offsets in the test set", () => {
    expect(clock(75)).toBe("1m 15s");
    expect(clock(3725)).toBe("1h 02m");
  });
  it("uses seconds for point-wise results and window numbers for the CNN", () => {
    const base = { bins: 10, points_per_bin: 60, true: [], pred: [] };
    expect(timelinePosition({ ...base, unit: "second" }, 2)).toBe("2m 00s");
    expect(timelinePosition({ ...base, unit: "window" }, 2)).toBe("window 121");
  });
});

describe("niceTicks", () => {
  it("returns round values covering the range", () => {
    const t = niceTicks(0.17, 0.83);
    expect(t.every((v) => v >= 0.17 && v <= 0.83)).toBe(true);
    expect(t.length).toBeGreaterThanOrEqual(3);
    expect(t).toEqual([0.2, 0.4, 0.6, 0.8]);
  });
  it("does not loop or throw on a flat series", () => {
    expect(niceTicks(0.5, 0.5)).toEqual([0.5]);
  });
});

describe("runs", () => {
  it("merges consecutive equal cells", () => {
    expect(runs([0, 0, 1, 1, 1, 2, 0])).toEqual([[0, 0, 2], [1, 2, 3], [2, 5, 1], [0, 6, 1]]);
    expect(runs([])).toEqual([]);
  });
});

describe("insight", () => {
  it("flags AUC at or below chance", () => {
    expect(insight("Pre-ictal", { sensitivity: 0.5, specificity: 0.5, auc: 0.41 })).toMatch(/below chance/);
  });
  it("flags missed events and false alarms, and stays quiet when fine", () => {
    expect(insight("Ictal", { sensitivity: 0, specificity: 1, auc: 0.9 })).toMatch(/no event/);
    expect(insight("Ictal", { sensitivity: 0.9, specificity: 0.3, auc: 0.9 })).toMatch(/false alarms/);
    expect(insight("Ictal", { sensitivity: 0.9, specificity: 0.95, auc: 0.95 })).toBeNull();
  });
});

describe("estimateSeconds", () => {
  it("scales previous seconds-per-epoch to the chosen epochs", () => {
    expect(estimateSeconds([{ duration_s: 20, epochs: 10 }, { duration_s: 60, epochs: 20 }], 100)).toBe(250);
  });
  it("returns null without usable history", () => {
    expect(estimateSeconds([], 50)).toBeNull();
    expect(estimateSeconds([{ duration_s: null, epochs: 5 }], 50)).toBeNull();
  });
});

describe("perHour / auc", () => {
  it("formats false alarms per hour", () => {
    expect(perHour(2.345)).toBe("2.3");
    expect(perHour(12.6)).toBe("13");
    expect(perHour(null)).toBe("–");
    expect(perHour(undefined)).toBe("–");
  });
  it("formats AUC with two decimals", () => {
    expect(auc(0.8765)).toBe("0.88");
    expect(auc(null)).toBe("–");
  });
});

describe("signedDelta", () => {
  it("always shows the sign of a change", () => {
    expect(signedDelta(0.034)).toBe("+0.03");
    expect(signedDelta(-0.124)).toBe("−0.12");
    expect(signedDelta(1.26, 1)).toBe("+1.3");
  });
  it("shows no sign for zero, also after rounding", () => {
    expect(signedDelta(0)).toBe("0.00");
    expect(signedDelta(-0.001)).toBe("0.00");
    expect(signedDelta(0.004, 2)).toBe("0.00");
  });
  it("shows a dash when a value is missing", () => {
    expect(signedDelta(null)).toBe("–");
    expect(signedDelta(undefined)).toBe("–");
    expect(signedDelta(Number.NaN)).toBe("–");
  });
});

describe("deltaTone", () => {
  it("higher is better by default", () => {
    expect(deltaTone(0.05, false)).toBe("better");
    expect(deltaTone(-0.05, false)).toBe("worse");
  });
  it("lower is better for false alarms", () => {
    expect(deltaTone(-1, true)).toBe("better");
    expect(deltaTone(1, true)).toBe("worse");
  });
  it("is neutral for zero, within the epsilon, or missing values", () => {
    expect(deltaTone(0, true)).toBe("same");
    expect(deltaTone(0.004, false, 0.005)).toBe("same");
    expect(deltaTone(null, false)).toBe("none");
    expect(deltaTone(undefined, true)).toBe("none");
  });
});
