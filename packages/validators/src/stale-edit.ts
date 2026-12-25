import { z } from "zod";

/** Code of the 409 a write answers when the record changed after the editor loaded it. */
export const STALE_EDIT_CODE = "stale_version";

/**
 * The token an edit form sends back: the record's `updatedAt` as it was loaded, as an ISO
 * instant. Optional, so writers that are not a form (bulk actions, syncs, workers) are unaffected.
 */
export const expectedUpdatedAtSchema = z.string().datetime({ offset: true }).optional();

/** True when a refusal's code says the record changed under the editor. */
export function isStaleEditCode(code: string | null | undefined): boolean {
  return code === STALE_EDIT_CODE;
}

/** What a `stale_version` refusal carries: when the record last changed. */
export type StaleEditMeta = { currentUpdatedAt?: string };
