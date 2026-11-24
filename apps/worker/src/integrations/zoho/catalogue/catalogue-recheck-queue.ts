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
 * beside a pass). One job per kind of change and scope waits at a time: asking again while one
 * waits adds nothing, since the waiting job reads the holds when it runs.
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
          jobId: `recheck-${waitsFor.join("+")}-${scopeRef ?? "all"}`,
          removeOnComplete: true,
          removeOnFail: 100,
        },
      );
    },
  };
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
