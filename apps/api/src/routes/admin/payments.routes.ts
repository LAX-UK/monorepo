import {
  adminPaymentsListQuerySchema,
  adminRecordBankTransferBodySchema,
  adminRefundBuyerBodySchema,
  adminRefundGroupDeliveryBodySchema,
} from "@auction/validators";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireFinanceAccess,
  requirePaymentManualReviewWrite,
} from "../../middleware/require-capability.js";
import type { AdminPaymentsRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import {
  adminGroupDeliveryParamSchema,
  adminPaymentIdParamSchema,
  unappliedMoneyKeyParamSchema,
} from "./_schemas.js";
import type { AdminHono, AdminStaffMutationGuards } from "./_shared.js";

export function attachAdminPaymentsListRoutes(
  finance: AdminHono,
  container: AdminPaymentsRoutesContainer,
): void {
  finance.get(
    "/payments",
    requireFinanceAccess,
    zValidator("query", adminPaymentsListQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const page = await container.admin.payments.listPage({
        limit: q.limit,
        offset: q.offset,
        ...(q.status ? { status: q.status } : {}),
        ...(q.q ? { q: q.q } : {}),
        ...(q.fulfilment ? { fulfilmentStatuses: q.fulfilment } : {}),
        ...(q.xero ? { xeroInvoice: q.xero } : {}),
      });
      return c.json({
        data: page.rows,
        meta: {
          total: page.total,
          limit: page.limit,
          offset: page.offset,
          summary: page.summary,
        },
      });
    },
  );
}

export function attachAdminPaymentsManualReviewRoutes(
  finance: AdminHono,
  container: AdminPaymentsRoutesContainer,
  guards: AdminStaffMutationGuards,
): void {
  finance.get("/payments/manual-review", requireFinanceAccess, async (c) => {
    const data = await container.admin.manualReviewPayments.listManualReviewPayments();
    return c.json({ data });
  });

  finance.post(
    "/payments/:id/capture-and-process",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.capture-and-process"),
    zValidator("param", adminPaymentIdParamSchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const role = c.get("userRole") ?? "client";
      const staffRoles = c.get("userStaffRoles");
      const { id } = c.req.valid("param");
      const result = await container.admin.payments.releaseManualReviewForCapture(
        userId,
        role,
        id,
        staffRoles,
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) =>
          c.json(
            { error: error.message, ...(error.code ? { code: error.code } : {}) },
            asHttpStatus(error.status),
          ),
      );
    },
  );

  // Finance has seen the bank transfer for an invoice above the online limit arrive.
  finance.post(
    "/payments/:id/record-bank-transfer",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.record-bank-transfer"),
    zValidator("param", adminPaymentIdParamSchema),
    zValidator("json", adminRecordBankTransferBodySchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await container.admin.payments.recordBankTransferReceived(
        {
          userId: c.get("userId") as string,
          role: c.get("userRole") ?? "client",
          staffRoles: c.get("userStaffRoles"),
        },
        id,
        c.req.valid("json"),
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) =>
          c.json(
            {
              error: error.message,
              ...("code" in error && error.code ? { code: error.code } : {}),
            },
            asHttpStatus(error.status),
          ),
      );
    },
  );

  finance.post(
    "/payments/:id/refund-buyer",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.refund-buyer"),
    zValidator("param", adminPaymentIdParamSchema),
    zValidator("json", adminRefundBuyerBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const role = c.get("userRole") ?? "client";
      const staffRoles = c.get("userStaffRoles");
      const { id } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      const result = await container.admin.payments.refundManualReviewPayment(
        userId,
        role,
        id,
        staffRoles,
        reason,
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) => c.json({ error: error.message }, asHttpStatus(error.status)),
      );
    },
  );

  finance.post(
    "/payments/:id/reinstate-blocked-capture",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.reinstate-blocked-capture"),
    zValidator("param", adminPaymentIdParamSchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await container.admin.payments.reinstateBlockedCapture(
        c.get("userId") as string,
        c.get("userRole") ?? "client",
        id,
        c.get("userStaffRoles"),
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) => c.json({ error: error.message }, asHttpStatus(error.status)),
      );
    },
  );

  finance.post(
    "/payments/:id/refund-blocked-capture",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.refund-blocked-capture"),
    zValidator("param", adminPaymentIdParamSchema),
    zValidator("json", adminRefundBuyerBodySchema),
    async (c) => {
      const { id } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      const result = await container.admin.payments.refundBlockedCapture(
        c.get("userId") as string,
        c.get("userRole") ?? "client",
        id,
        c.get("userStaffRoles"),
        reason,
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) => c.json({ error: error.message }, asHttpStatus(error.status)),
      );
    },
  );

  // Finance refunds the courier part of a combined payment on its own. The refund names the
  // quote, so the refund webhook moves no invoice and claws nothing back from a seller.
  finance.post(
    "/payment-groups/:groupId/deliveries/:quoteId/refund",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.refund-group-delivery"),
    zValidator("param", adminGroupDeliveryParamSchema),
    zValidator("json", adminRefundGroupDeliveryBodySchema),
    async (c) => {
      const { groupId, quoteId } = c.req.valid("param");
      const { reason, amountPence } = c.req.valid("json");
      const result = await container.admin.payments.refundGroupDelivery({
        actorUserId: c.get("userId") as string,
        role: c.get("userRole") ?? "client",
        staffRoles: c.get("userStaffRoles"),
        paymentGroupId: groupId,
        deliveryQuoteId: quoteId,
        ...(amountPence !== undefined ? { amountPence } : {}),
        reason,
      });
      return result.match(
        (data) => c.json({ data }),
        (error) => c.json({ error: error.message }, asHttpStatus(error.status)),
      );
    },
  );

  // Finance closes an unapplied-money task once they have dealt with the money another way.
  finance.post(
    "/payments/unapplied-money/:key/mark-handled",
    requirePaymentManualReviewWrite,
    guards.requireStepUp,
    guards.idempotent("payments.unapplied-money-mark-handled"),
    zValidator("param", unappliedMoneyKeyParamSchema),
    zValidator("json", adminRefundBuyerBodySchema),
    async (c) => {
      const { key } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      const result = await container.admin.payments.markUnappliedMoneyHandled(
        c.get("userId") as string,
        c.get("userRole") ?? "client",
        key,
        c.get("userStaffRoles"),
        reason,
      );
      return result.match(
        () => c.json({ ok: true }),
        (error) => c.json({ error: error.message }, asHttpStatus(error.status)),
      );
    },
  );
}
