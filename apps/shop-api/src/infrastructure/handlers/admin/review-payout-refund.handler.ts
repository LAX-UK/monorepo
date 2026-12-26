import type { RefundReviewResult } from "@auction/shop-contracts";
import {
  REFUND_REVIEW_CAPABILITY,
  type ReviewPayoutRefundCommand,
  reviewPayoutRefund,
} from "../../../application/admin/review-payout-refund.service.js";
import { withAdminIdempotency } from "../../../application/admin/with-admin-idempotency.js";
import type { ShopUnitOfWorkFactory } from "../../../application/ports/shop-unit-of-work.js";
import { createDrizzlePayoutRefundReviewRepository } from "../../drizzle-payout-refund-review.repository.js";
import { shopPhaseDbSession } from "../../drizzle-shop-transaction-effects.js";

export type ReviewPayoutRefundHandlerCommand = ReviewPayoutRefundCommand & {
  idempotencyKey: string;
};

/** One transaction per review; a replay with the same idempotency key returns the first result. */
export function createReviewPayoutRefundHandler(deps: {
  uow: ShopUnitOfWorkFactory;
}): (command: ReviewPayoutRefundHandlerCommand) => Promise<RefundReviewResult> {
  return async ({ idempotencyKey, ...command }) =>
    deps.uow.run(async (tx) =>
      withAdminIdempotency({
        tx,
        commandType: `${REFUND_REVIEW_CAPABILITY}.refund_review`,
        idempotencyKey,
        actorSubjectId: command.actorSubjectId,
        requestPayload: command,
        run: () =>
          reviewPayoutRefund(
            {
              repository: createDrizzlePayoutRefundReviewRepository(shopPhaseDbSession(tx)),
              audit: tx.audit,
            },
            command,
          ),
      }),
    );
}
