import {
  ADMIN_REFUND_PURPOSES,
  ADMIN_REFUND_REASONS,
  type AdminRefundPurpose,
  type AdminRefundReason,
} from "@auction/shop-contracts";

export type RefundRequestFlags = {
  purpose?: AdminRefundPurpose;
  reason?: AdminRefundReason;
};

/**
 * `--purpose` and `--refund-reason` of `shop-ops refund request`. They say what the refund is for
 * (`delivery`) and why staff are refunding (`goodwill`, ...), as the admin refund dialog does, so a
 * part of an order can be refunded from the CLI. `--reason` is the operator's own reason for
 * running the command and is a different flag. A value that is not listed is refused, not dropped.
 */
export function parseRefundRequestFlags(
  readArg: (flag: string) => string | undefined,
): RefundRequestFlags {
  const purpose = readArg("--purpose")?.trim();
  const reason = readArg("--refund-reason")?.trim();
  const flags: RefundRequestFlags = {};
  if (purpose !== undefined) {
    const match = ADMIN_REFUND_PURPOSES.find((candidate) => candidate === purpose);
    if (!match) {
      throw new Error(`--purpose must be one of: ${ADMIN_REFUND_PURPOSES.join(", ")}`);
    }
    flags.purpose = match;
  }
  if (reason !== undefined) {
    const match = ADMIN_REFUND_REASONS.find((candidate) => candidate === reason);
    if (!match) {
      throw new Error(`--refund-reason must be one of: ${ADMIN_REFUND_REASONS.join(", ")}`);
    }
    flags.reason = match;
  }
  return flags;
}
