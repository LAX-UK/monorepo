import type { HoldWaitsFor } from "@auction/artwork-register-contracts";
import type { CatalogueRecheckHook } from "./catalogue-live-apply.js";

/** The catalogue queue's job for a LAX-side re-check of holds (design 3.3). */
export const ZOHO_CATALOGUE_RECHECK_JOB_NAME = "zoho-catalogue-recheck" as const;

export type CatalogueRecheckJobData = {
  waitsFor: HoldWaitsFor[];
  scopeRef: string | null;
};

/**
 * The re-check hook as a queued job on the catalogue's own queue (concurrency 1, so it never runs
 * beside a pass). One job per kind of change and scope at a time, by BullMQ's deduplication (not a
 * fixed job id): asking again while one is queued adds nothing, since that job reads the holds
 * when it runs. The deduplication ends when the job completes or fails, and neither is kept, so a
 * failed re-check never blocks the next request (a retained failed job with a fixed id would turn
 * the hook off until it aged out). A request made while one is running is covered by the
 * 15-minute safety net.
 */
export function createQueueRecheckHook(queue: {
  add(name: string, data: CatalogueRecheckJobData, opts: Record<string, unknown>): Promise<unknown>;
}): CatalogueRecheckHook {
  return {
    async request(input) {
      const waitsFor = [...input.waitsFor].sort();
      const scopeRef = input.scopeRef ?? null;
      await queue.add(
        ZOHO_CATALOGUE_RECHECK_JOB_NAME,
        { waitsFor, scopeRef },
        {
          deduplication: { id: recheckDeduplicationId(waitsFor, scopeRef) },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    },
  };
}

/** The deduplication key of a re-check: its kinds of change (sorted) and scope. */
export function recheckDeduplicationId(
  waitsFor: readonly HoldWaitsFor[],
  scopeRef: string | null,
): string {
  return `recheck-${[...waitsFor].sort().join("+")}-${scopeRef ?? "all"}`;
}

/** Reads a queued re-check's data, or null when it is not one. */
export function recheckJobData(data: unknown): CatalogueRecheckJobData | null {
  if (!data || typeof data !== "object") return null;
  const { waitsFor, scopeRef } = data as Record<string, unknown>;
  if (!Array.isArray(waitsFor) || !waitsFor.every((w) => typeof w === "string")) return null;
  return {
    waitsFor: waitsFor as HoldWaitsFor[],
    scopeRef: typeof scopeRef === "string" ? scopeRef : null,
  };
}
