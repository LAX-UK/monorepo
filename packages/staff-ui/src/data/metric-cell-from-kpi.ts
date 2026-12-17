import type { MetricCellItem, MetricComparison, MetricTone } from "@auction/ui/lax";
import type * as React from "react";

/**
 * The fields of the older `KpiTile` that a `MetricCell` can show. A KPI builder keeps producing
 * these; the adapter turns them into the cell's item, so builders and renderers change one at a
 * time. `trendSlot`, `trendTone`, `variant`, `text`, `emphasize`, `clickable` and `className` have
 * no cell equivalent and are ignored (the cell's trend is the ink sparkline, tone is on the icon
 * and top bar).
 */
export type KpiTileLike = {
  /** The cell needs a plain-text label and a stable key; the tile's label may be a node. */
  id: string;
  label: string;
  value: React.ReactNode;
  /** "+12%" or "▲ 3". Only a text delta can be shown in the cell's change chip. */
  delta?: React.ReactNode;
  deltaTone?: "positive" | "negative" | "neutral";
  deltaDirection?: "up" | "down" | "flat";
  deltaPercent?: string;
  /** "vs 7 days ago": the chip's basis, or the hint when there is no change to hang it on. */
  compareHint?: string;
  /** Shown as the hint, in the warning tone (the tile's warning callout, not a failure). */
  anomaly?: string;
  trend?: readonly number[];
  icon?: React.ReactNode;
  semanticTone?: "default" | "emphasis" | "warning" | "danger";
  /** The list behind the number. */
  href?: string;
};

const TONE: Record<NonNullable<KpiTileLike["semanticTone"]>, MetricTone> = {
  default: "neutral",
  emphasis: "neutral",
  warning: "attention",
  danger: "critical",
};

function directionOf(text: string): MetricComparison["direction"] {
  if (/^[+↑▲]/.test(text)) return "up";
  if (/^[-−↓▼]/.test(text)) return "down";
  return "flat";
}

function comparisonOf(tile: KpiTileLike): MetricComparison | undefined {
  // Same precedence as `KpiTile`: an explicit `delta` first, the structured fields only without it.
  let text: string;
  let direction: MetricComparison["direction"];
  if (tile.delta !== undefined && tile.delta !== null) {
    // A node cannot go in the change chip, and it still hides the structured delta, as in the tile.
    if (typeof tile.delta !== "string" || tile.delta === "") return undefined;
    text = tile.delta;
    direction = directionOf(text);
  } else if (tile.deltaDirection) {
    // A direction with no percent is an arrow on its own: the chip keeps the arrow, no text.
    text = tile.deltaPercent ?? "";
    direction = tile.deltaDirection;
  } else {
    return undefined;
  }
  return {
    text: text.replace(/^[↑↓▲▼]\s*/, ""),
    direction,
    tone: tile.deltaTone ?? "neutral",
    ...(tile.compareHint ? { basis: tile.compareHint } : {}),
  };
}

/** A KPI tile's props as the `MetricCell` item that shows the same figure. */
export function metricCellFromKpiTile(tile: KpiTileLike): MetricCellItem {
  const comparison = comparisonOf(tile);
  // A hint under the value: the anomaly first; the compare line only when no change carries it.
  const hint = tile.anomaly ?? (comparison ? undefined : tile.compareHint);
  return {
    id: tile.id,
    label: tile.label,
    value: tile.value === "" || tile.value === undefined ? null : tile.value,
    ...(tile.icon ? { icon: tile.icon } : {}),
    tone: TONE[tile.semanticTone ?? "default"],
    ...(comparison ? { comparison } : {}),
    ...(tile.trend && tile.trend.length > 1 ? { trend: tile.trend } : {}),
    ...(tile.href ? { href: tile.href } : {}),
    ...(hint ? { hint, hintTone: tile.anomaly ? ("warning" as const) : ("neutral" as const) } : {}),
  };
}
