import { describe, expect, it } from "vitest";
import { metricCellFromKpiTile } from "./metric-cell-from-kpi.js";

const base = { id: "revenue", label: "Revenue", value: "£1,250.00" };

describe("metricCellFromKpiTile", () => {
  it("keeps the label, value and id", () => {
    expect(metricCellFromKpiTile(base)).toEqual({
      id: "revenue",
      label: "Revenue",
      value: "£1,250.00",
      tone: "neutral",
    });
  });

  it("turns a structured delta into the change chip, with the compare line as its basis", () => {
    const item = metricCellFromKpiTile({
      ...base,
      deltaDirection: "up",
      deltaPercent: "12%",
      deltaTone: "positive",
      compareHint: "vs 7 days ago",
    });
    expect(item.comparison).toEqual({
      text: "12%",
      direction: "up",
      tone: "positive",
      basis: "vs 7 days ago",
    });
    expect(item.hint).toBeUndefined();
  });

  it("reads direction from a text delta and drops its arrow glyph", () => {
    expect(metricCellFromKpiTile({ ...base, delta: "+12%" }).comparison).toMatchObject({
      text: "+12%",
      direction: "up",
    });
    expect(metricCellFromKpiTile({ ...base, delta: "↓ 3" }).comparison).toMatchObject({
      text: "3",
      direction: "down",
    });
    expect(metricCellFromKpiTile({ ...base, delta: "0%" }).comparison?.direction).toBe("flat");
  });

  it("ignores a delta that is a node", () => {
    expect(metricCellFromKpiTile({ ...base, delta: { type: "span" } as never }).comparison).toBe(
      undefined,
    );
  });

  it("keeps the compare line as a hint when there is no change, and the anomaly as a warning hint", () => {
    expect(metricCellFromKpiTile({ ...base, compareHint: "since Monday" })).toMatchObject({
      hint: "since Monday",
      hintTone: "neutral",
    });
    expect(
      metricCellFromKpiTile({ ...base, anomaly: "Unusually low", compareHint: "since Monday" }),
    ).toMatchObject({ hint: "Unusually low", hintTone: "warning" });
  });

  it("maps the semantic tone", () => {
    expect(metricCellFromKpiTile({ ...base, semanticTone: "warning" }).tone).toBe("attention");
    expect(metricCellFromKpiTile({ ...base, semanticTone: "danger" }).tone).toBe("critical");
    expect(metricCellFromKpiTile({ ...base, semanticTone: "emphasis" }).tone).toBe("neutral");
  });

  it("passes a real trend, drops a single point, and passes href and icon", () => {
    expect(metricCellFromKpiTile({ ...base, trend: [1, 2, 3], href: "/lots" })).toMatchObject({
      trend: [1, 2, 3],
      href: "/lots",
    });
    expect(metricCellFromKpiTile({ ...base, trend: [1] }).trend).toBeUndefined();
  });

  it("shows an empty value as unknown", () => {
    expect(metricCellFromKpiTile({ ...base, value: "" }).value).toBeNull();
  });

  it("follows the tile: a text delta wins over the structured delta", () => {
    const item = metricCellFromKpiTile({
      ...base,
      delta: "-4%",
      deltaDirection: "up",
      deltaPercent: "12%",
      deltaTone: "negative",
    });
    expect(item.comparison).toMatchObject({ text: "-4%", direction: "down", tone: "negative" });
  });

  it("lets a node delta hide the structured delta, as the tile does", () => {
    const item = metricCellFromKpiTile({
      ...base,
      delta: { type: "span" } as never,
      deltaDirection: "up",
      deltaPercent: "12%",
    });
    expect(item.comparison).toBeUndefined();
  });

  it("keeps a direction with no percent as an arrow on its own", () => {
    expect(metricCellFromKpiTile({ ...base, deltaDirection: "down" }).comparison).toEqual({
      text: "",
      direction: "down",
      tone: "neutral",
    });
    expect(
      metricCellFromKpiTile({ ...base, deltaDirection: "up", delta: undefined }).comparison,
    ).toMatchObject({ text: "", direction: "up" });
  });

  it("maps an anomaly to the warning tone, not the negative one", () => {
    const item = metricCellFromKpiTile({ ...base, anomaly: "Spike", deltaDirection: "up" });
    expect(item.hint).toBe("Spike");
    expect(item.hintTone).toBe("warning");
    expect(item.hintTone).not.toBe("negative");
  });
});
