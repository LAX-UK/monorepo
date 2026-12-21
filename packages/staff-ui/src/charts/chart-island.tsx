"use client";

import { useEffect } from "react";
import { attachCharts } from "./chart-island-core.js";

/**
 * Mount once on any page that draws charts. Charts are server-rendered SVG and HTML; this adds
 * the crosshair, the tooltip, the arrow keys, the phone readout and the table toggle to all of
 * them through one set of document listeners. Renders nothing.
 */
export function StaffChartIsland() {
  useEffect(() => attachCharts(), []);
  return null;
}
