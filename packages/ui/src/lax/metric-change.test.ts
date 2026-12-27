import { describe, expect, it } from "vitest";
import { metricChange } from "./metric-change.js";

const basis = "vs previous 30 days";

describe("metricChange", () => {
  it("reports a rise as up, rounded to a whole percent", () => {
    expect(metricChange({ current: 112, prior: 100, basis })).toEqual({
      text: "12%",
      direction: "up",
      tone: "neutral",
      basis,
    });
  });

  it("reports a fall as down", () => {
    expect(metricChange({ current: 80, prior: 100, basis })?.direction).toBe("down");
  });

  it("calls an unchanged figure flat and neutral whatever the rise means", () => {
    expect(metricChange({ current: 100.2, prior: 100, basis, rise: "good" })).toMatchObject({
      text: "0%",
      direction: "flat",
      tone: "neutral",
    });
  });

  it("tones by whether a rise is good news", () => {
    expect(metricChange({ current: 120, prior: 100, basis, rise: "good" })?.tone).toBe("positive");
    expect(metricChange({ current: 80, prior: 100, basis, rise: "good" })?.tone).toBe("negative");
    expect(metricChange({ current: 120, prior: 100, basis, rise: "bad" })?.tone).toBe("negative");
    expect(metricChange({ current: 80, prior: 100, basis, rise: "bad" })?.tone).toBe("positive");
  });

  it("has nothing to say without an earlier figure or with a non-finite one", () => {
    expect(metricChange({ current: 5, prior: 0, basis })).toBeUndefined();
    expect(metricChange({ current: 5, prior: -1, basis })).toBeUndefined();
    expect(metricChange({ current: Number.NaN, prior: 5, basis })).toBeUndefined();
    expect(metricChange({ current: 5, prior: Number.POSITIVE_INFINITY, basis })).toBeUndefined();
  });

  it("caps a huge change at >999%", () => {
    expect(metricChange({ current: 100_000, prior: 10, basis })?.text).toBe(">999%");
  });
});
