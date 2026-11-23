import { createHash } from "node:crypto";

/**
 * Notices from Zoho that a print run (`Print_Products` record) changed: the catalogue-master
 * design's `LAX print notice` workflow rule. The API stores each one as an inbound webhook event
 * under this source and the worker reads the record itself, so the notice only says which record
 * and when it changed.
 */
export const ZOHO_PRINT_PRODUCT_WEBHOOK_SOURCE = "zoho_print_product" as const;

/** What the API stores as the routing of a print run notice. */
export type ZohoPrintProductNoticeRouting = {
  recordId: string;
  /** Zoho's modified time for the change, ISO 8601. Required: two saves are two notices. */
  modifiedTime: string;
};

/**
 * The key a notice is stored (and queued) under: the same record at the same modified time is one
 * notice, so Zoho retrying a delivery stores it once, and two saves in the same minute are two.
 */
export function zohoPrintProductNoticeEventKey(routing: ZohoPrintProductNoticeRouting): string {
  // Job ids cannot contain a colon, so the key is a hash of the two parts.
  const digest = createHash("sha256")
    .update(`${routing.recordId}|${routing.modifiedTime}`)
    .digest("hex");
  return `zoho-print-${digest.slice(0, 40)}`;
}
