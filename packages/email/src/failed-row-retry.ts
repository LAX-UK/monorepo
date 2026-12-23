import type { EmailSuppressionReason } from "@auction/db/schema";
import { emailHash } from "./email-hash.js";
import { suppressionBlocksTemplate } from "./suppression-policy.js";

/** What of an outbox row decides whether a failed email may be queued again. */
export type FailedRowFacts = {
  status: string | null;
  template: string | null;
  toEmailHash: string | null;
  /** The address and variables are still held (not purged). */
  contentRetained: boolean;
  /** The provider's id for the email; set once the provider accepted it. */
  providerMessageId: string | null;
};

/**
 * The one rule for a failed row: it may be queued again only when it failed, was queued with this
 * template for this address, still holds its content, was never accepted by the provider (a
 * second send would reach the person twice and orphan the first one's reports), and its address
 * is not suppressed for this template. `retryFailedInTransaction` applies it, and so does the
 * "Try again" offered to staff, so the two cannot disagree.
 */
export function failedRowRetryable(
  row: FailedRowFacts,
  expected: { template: string; to: string },
  suppressionReason: EmailSuppressionReason | null,
): boolean {
  return (
    row.status === "failed" &&
    row.template === expected.template &&
    row.toEmailHash === emailHash(expected.to) &&
    row.contentRetained &&
    row.providerMessageId === null &&
    !(suppressionReason !== null && suppressionBlocksTemplate(suppressionReason, expected.template))
  );
}
