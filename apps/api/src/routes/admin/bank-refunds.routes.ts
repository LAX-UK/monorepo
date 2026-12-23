import { type UserRole, normalizeUserRoleOrClient } from "@auction/types";
import {
  approveDirectBankRefundBodySchema,
  bankRefundPaymentIdParamSchema,
  correctBankSourceBodySchema,
  directBankRefundIdParamSchema,
  directBankRefundListQuerySchema,
  eligibleBankRefundQuerySchema,
  recordBankSourceBodySchema,
  recordDirectBankRefundBodySchema,
  requestDirectBankRefundBodySchema,
  withdrawDirectBankRefundBodySchema,
} from "@auction/validators";
import type { Context } from "hono";
import type { ContainerDirectBankRefundSlice } from "../../container/container-slices.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireDirectBankRefund,
  requireDirectBankRefundRead,
} from "../../middleware/require-capability.js";
import {
  type DirectBankRefundActor,
  DirectBankRefundError,
} from "../../services/direct-bank-refund/direct-bank-refund.service.js";
import type { AdminHono, AdminStaffMutationGuards } from "./_shared.js";

function actorOf(c: Context): DirectBankRefundActor {
  return {
    userId: c.get("userId") as string,
    role: normalizeUserRoleOrClient(c.get("userRole")) as UserRole,
    staffRoles: c.get("userStaffRoles"),
  };
}

/** Runs one step and answers with its data, or with the refusal's code and its one sentence. */
async function respond<T>(c: Context, step: () => Promise<T>) {
  try {
    return c.json({ data: await step() });
  } catch (error) {
    if (error instanceof DirectBankRefundError) {
      return c.json({ error: error.message, code: error.code }, error.status);
    }
    throw error;
  }
}

/**
 * Bank refunds: money paid back outside Stripe, to the account it came from only. Finance read
 * sees the list and the trail. Asking, approving, withdrawing, recording, and recording or
 * correcting a payment's sending account need finance write, a recent sign-in (the registry's
 * step-up gate) and an Idempotency-Key. Nothing here takes an account:
 * the destination is the sending account on record for the payment.
 */
export function attachAdminBankRefundRoutes(
  platform: AdminHono,
  container: ContainerDirectBankRefundSlice,
  guards: AdminStaffMutationGuards,
): void {
  const { directBankRefund } = container;

  /** GET /admin/finance/bank-refunds: newest first, optionally one status. */
  platform.get(
    "/finance/bank-refunds",
    requireDirectBankRefundRead,
    zValidator("query", directBankRefundListQuerySchema),
    (c) =>
      respond(c, async () => ({
        refunds: await directBankRefund.list(actorOf(c), c.req.valid("query")),
      })),
  );

  /** GET /admin/finance/bank-refunds/eligible?paymentId=: the locked destination and credit notes. */
  platform.get(
    "/finance/bank-refunds/eligible",
    requireDirectBankRefundRead,
    zValidator("query", eligibleBankRefundQuerySchema),
    (c) => respond(c, () => directBankRefund.eligible(c.req.valid("query").paymentId)),
  );

  /** GET /admin/finance/bank-refunds/:refundId: one refund with its audit trail. */
  platform.get(
    "/finance/bank-refunds/:refundId",
    requireDirectBankRefundRead,
    zValidator("param", directBankRefundIdParamSchema),
    (c) => respond(c, () => directBankRefund.get(actorOf(c), c.req.valid("param").refundId)),
  );

  /** POST /admin/finance/bank-refunds: ask for a refund to the payment's source account. */
  platform.post(
    "/finance/bank-refunds",
    requireDirectBankRefund,
    guards.idempotent("bank-refund.request"),
    zValidator("json", requestDirectBankRefundBodySchema),
    (c) =>
      respond(c, () =>
        directBankRefund.request(
          actorOf(c),
          c.req.valid("json"),
          (c.req.header("Idempotency-Key") ?? "").trim(),
        ),
      ),
  );

  /** POST /admin/finance/bank-refunds/:refundId/approve: the second person's approval. */
  platform.post(
    "/finance/bank-refunds/:refundId/approve",
    requireDirectBankRefund,
    guards.idempotent("bank-refund.approve"),
    zValidator("param", directBankRefundIdParamSchema),
    zValidator("json", approveDirectBankRefundBodySchema),
    (c) => respond(c, () => directBankRefund.approve(actorOf(c), c.req.valid("param").refundId)),
  );

  /** POST /admin/finance/bank-refunds/:refundId/withdraw: take a mistaken request back, with a reason. */
  platform.post(
    "/finance/bank-refunds/:refundId/withdraw",
    requireDirectBankRefund,
    guards.idempotent("bank-refund.withdraw"),
    zValidator("param", directBankRefundIdParamSchema),
    zValidator("json", withdrawDirectBankRefundBodySchema),
    (c) =>
      respond(c, () =>
        directBankRefund.withdraw(actorOf(c), c.req.valid("param").refundId, c.req.valid("json")),
      ),
  );

  /** POST /admin/finance/bank-refunds/:refundId/record: the day it was paid; books follow. */
  platform.post(
    "/finance/bank-refunds/:refundId/record",
    requireDirectBankRefund,
    guards.idempotent("bank-refund.record"),
    zValidator("param", directBankRefundIdParamSchema),
    zValidator("json", recordDirectBankRefundBodySchema),
    (c) =>
      respond(c, () =>
        directBankRefund.record(actorOf(c), c.req.valid("param").refundId, c.req.valid("json")),
      ),
  );

  /** PUT /admin/payments/:paymentId/bank-source: where the payment's money came from (bank payments only). */
  platform.put(
    "/payments/:paymentId/bank-source",
    requireDirectBankRefund,
    guards.idempotent("payment.bank-source"),
    zValidator("param", bankRefundPaymentIdParamSchema),
    zValidator("json", recordBankSourceBodySchema),
    (c) =>
      respond(c, () =>
        directBankRefund.recordBankSource(
          actorOf(c),
          c.req.valid("param").paymentId,
          c.req.valid("json"),
        ),
      ),
  );

  /** POST /admin/payments/:paymentId/bank-source/correction: a reviewed, superseding record. */
  platform.post(
    "/payments/:paymentId/bank-source/correction",
    requireDirectBankRefund,
    guards.idempotent("payment.bank-source.correct"),
    zValidator("param", bankRefundPaymentIdParamSchema),
    zValidator("json", correctBankSourceBodySchema),
    (c) =>
      respond(c, () =>
        directBankRefund.correctBankSource(
          actorOf(c),
          c.req.valid("param").paymentId,
          c.req.valid("json"),
        ),
      ),
  );
}
