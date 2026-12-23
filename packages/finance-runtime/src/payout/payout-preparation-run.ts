import { type PreparationBlocker, preparationReadiness } from "@auction/domain";
import { type PayoutSettlementDeps, listSettlementEntityIds } from "./payout-helpers.js";
import { createSettlement } from "./payout-settlement.js";

/** What one pass of the preparation step did across every seller with something waiting. */
export type PayoutPreparationSummary = {
  /** False when a hold, the settlement period or when it starts is unset: nothing was prepared. */
  preparable: boolean;
  blockers: PreparationBlocker[];
  sellers: number;
  /** Payouts opened by this pass. */
  opened: number;
  /** Open payouts this pass added lines to. */
  extended: number;
  /** Sellers with nothing ready to add (everything still clearing, in a dispute or held). */
  nothingReady: number;
  /** Sellers whose payout is being paid, or who have several open payouts to combine first. */
  skipped: number;
  failed: number;
};

const EMPTY: Omit<PayoutPreparationSummary, "preparable" | "blockers"> = {
  sellers: 0,
  opened: 0,
  extended: 0,
  nothingReady: 0,
  skipped: 0,
  failed: 0,
};

/**
 * The hourly preparation step: adds to each seller's open payout every sale that has cleared. It
 * moves no money and sends nothing, so it is safe in every mode. While a setting it needs is unset
 * it does nothing and says so, so no seller on that site is paid on a guessed value.
 */
export async function runPayoutPreparation(
  deps: PayoutSettlementDeps,
  opts: {
    now?: Date;
    log?: { error(fields: Record<string, unknown>, message: string): void };
  } = {},
): Promise<PayoutPreparationSummary> {
  if (!deps.transactionRunner) throw new Error("payout_transactions_not_configured");
  const settings = await deps.transactionRunner.runInTransaction((tx) =>
    deps.clearingSettingsForTx(tx).read(),
  );
  const readiness = preparationReadiness(settings);
  if (!readiness.preparable) {
    return { ...EMPTY, preparable: false, blockers: readiness.blockers };
  }
  const now = opts.now ?? new Date();
  const summary: PayoutPreparationSummary = { ...EMPTY, preparable: true, blockers: [] };
  const sellers = await listSettlementEntityIds(deps);
  summary.sellers = sellers.length;
  for (const legalEntityId of sellers) {
    try {
      const result = await createSettlement(deps, null, { legalEntityId, periodEnd: now });
      if (result.ok) {
        if (result.created) summary.opened += 1;
        else summary.extended += 1;
      } else if (result.reason === "payout_frozen" || result.reason === "needs_combining") {
        summary.skipped += 1;
      } else {
        summary.nothingReady += 1;
      }
    } catch (error) {
      summary.failed += 1;
      // The seller's id and what went wrong; nothing personal.
      opts.log?.error(
        { legalEntityId, error: error instanceof Error ? error.message : String(error) },
        "payout_preparation_seller_failed",
      );
    }
  }
  return summary;
}
