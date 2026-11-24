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

/**
 * Full live passes that failed or stopped in a row under the allow-list in force (0 once one
 * finishes). From 2 the sync alerts `zoho_catalogue_full_pass_failing`.
 */
export const zohoCatalogueFullPassFailuresGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_full_pass_failures",
  help: "Full live Zoho catalogue passes that failed or stopped in a row under the allow-list in force",
});

/**
 * Records the newest live pass could not apply because LAX Shop still masters the print catalogue
 * (`PRINT_CATALOGUE_MASTER=lax` while the worker is live): the flags are out of order.
 */
export const zohoCatalogueFlagsOutOfOrderGauge = new Gauge({
  name: "auction_worker_zoho_catalogue_flags_out_of_order",
  help: "Zoho catalogue records refused by LAX Shop in the newest live pass because PRINT_CATALOGUE_MASTER is still lax",
});

export function bindZohoCatalogueMetrics(reg: Registry): void {
  reg.registerMetric(zohoCatalogueHoldsGauge);
  reg.registerMetric(zohoCatalogueOldestHoldAgeGauge);
  reg.registerMetric(zohoCatalogueDriftGauge);
  reg.registerMetric(zohoCatalogueLastIncrementalGauge);
  reg.registerMetric(zohoCatalogueCreditFloorGauge);
  reg.registerMetric(zohoCatalogueFullPassFailuresGauge);
  reg.registerMetric(zohoCatalogueFlagsOutOfOrderGauge);
}
