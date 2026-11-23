import { Gauge, type Registry } from "prom-client";

/** Records held in the newest catalogue pass, by module (dry run: what would be held). */
export const zohoCatalogueHoldsGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_holds",
  help: "Zoho catalogue records held in the newest catalogue pass, by module",
  labelNames: ["module"] as const,
});

/** Seconds since the oldest Zoho change still held in the newest nightly pass; 0 when none. */
export const zohoCatalogueOldestHoldAgeGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_oldest_hold_age_seconds",
  help: "Age of the oldest Zoho change held in the newest nightly catalogue pass",
});

/** Records the newest nightly pass found different from LAX (drift), by module. */
export const zohoCatalogueDriftGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_drift",
  help: "Zoho catalogue records that differ from LAX in the newest nightly pass, by module",
  labelNames: ["module"] as const,
});

/** When the last incremental catalogue check finished, as a Unix time in seconds. */
export const zohoCatalogueLastIncrementalGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_last_incremental_success_timestamp_seconds",
  help: "When the last incremental Zoho catalogue check finished",
});

/** 1 while the catalogue passes are stopped at the API credit floor, 0 otherwise. */
export const zohoCatalogueCreditFloorGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_credit_floor_stopped",
  help: "1 while the Zoho catalogue passes are stopped at the API credit floor",
});

export function bindZohoCatalogueMetrics(reg: Registry): void {
  reg.registerMetric(zohoCatalogueHoldsGauge);
  reg.registerMetric(zohoCatalogueOldestHoldAgeGauge);
  reg.registerMetric(zohoCatalogueDriftGauge);
  reg.registerMetric(zohoCatalogueLastIncrementalGauge);
  reg.registerMetric(zohoCatalogueCreditFloorGauge);
}
