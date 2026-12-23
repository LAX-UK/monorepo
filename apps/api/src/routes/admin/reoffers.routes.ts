import { type UserRole, normalizeUserRoleOrClient } from "@auction/types";
import {
  invoiceIdParamSchema,
  lotIdOnlyParamSchema,
  recordSellerAnswerBodySchema,
  reinvoiceBodySchema,
  reofferIdParamSchema,
  sendReofferBodySchema,
  startReofferBodySchema,
  withdrawReofferBodySchema,
} from "@auction/validators";
import type { Context } from "hono";
import type { ContainerReofferSlice } from "../../container/container-slices.js";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireAuctionManage,
  requireBuyerDefault,
  requireLotsRead,
  requireReinvoice,
} from "../../middleware/require-capability.js";
import type { ReofferStaffActor } from "../../services/reoffer/reoffer-actors.js";
import { ReofferError } from "../../services/reoffer/reoffer-errors.js";
import type { AdminHono, AdminStaffMutationGuards } from "./_shared.js";

function staffActor(c: Context): ReofferStaffActor {
  return {
    userId: c.get("userId") as string,
    role: normalizeUserRoleOrClient(c.get("userRole")) as UserRole,
    staffRoles: c.get("userStaffRoles"),
  };
}

/** Runs one step and answers with its data, or with the refusal's code and words. */
async function respond<T>(c: Context, step: () => Promise<T>) {
  try {
    return c.json({ data: await step() });
  } catch (error) {
    if (error instanceof ReofferError) {
      return c.json({ error: error.message, code: error.code }, error.status);
    }
    throw error;
  }
}

/**
 * Staff steps of an offer to the next bidder after a buyer default. Starting, sending and
 * withdrawing need the buyer-default permission; recording the seller's answer needs
 * `auction.manage`. Each is a step-up action and carries a note or reason where the record needs one.
 */
export function attachAdminReofferRoutes(
  platform: AdminHono,
  container: ContainerReofferSlice,
  guards: AdminStaffMutationGuards,
): void {
  const { reoffer } = container;

  /** GET /admin/lots/:lotId/reoffers: every offer of the lot, with the bidder and the shortfall. */
  platform.get(
    "/lots/:lotId/reoffers",
    requireLotsRead,
    zValidator("param", lotIdOnlyParamSchema),
    (c) => respond(c, () => reoffer.reads.listForLot(c.req.valid("param").lotId)),
  );

  /** GET /admin/lots/:lotId/reoffer-preview: who the lot would be offered to next, and at what bid. */
  platform.get(
    "/lots/:lotId/reoffer-preview",
    requireLotsRead,
    zValidator("param", lotIdOnlyParamSchema),
    (c) => respond(c, () => reoffer.preview.previewForLot(c.req.valid("param").lotId)),
  );

  /** GET /admin/lots/:lotId/buyer-default: the default the lot's re-offer answers. */
  platform.get(
    "/lots/:lotId/buyer-default",
    requireLotsRead,
    zValidator("param", lotIdOnlyParamSchema),
    (c) => respond(c, () => reoffer.preview.buyerDefaultForLot(c.req.valid("param").lotId)),
  );

  /** POST /admin/lots/:lotId/reoffers: offer the defaulted lot to the next bidder (RA22). */
  platform.post(
    "/lots/:lotId/reoffers",
    requireBuyerDefault,
    guards.requireStepUp,
    zValidator("param", lotIdOnlyParamSchema),
    zValidator("json", startReofferBodySchema),
    (c) =>
      respond(c, () =>
        reoffer.start.start(staffActor(c), c.req.valid("param").lotId, c.req.valid("json")),
      ),
  );

  /** POST /admin/reoffers/:reofferId/seller-answer: record what the seller told staff (RA2, RA3, RA5). */
  platform.post(
    "/reoffers/:reofferId/seller-answer",
    requireAuctionManage,
    guards.requireStepUp,
    zValidator("param", reofferIdParamSchema),
    zValidator("json", recordSellerAnswerBodySchema),
    (c) => {
      const body = c.req.valid("json");
      return respond(c, () =>
        reoffer.consent.recordForSeller(staffActor(c), c.req.valid("param").reofferId, {
          answer: body.answer,
          note: body.note,
          preferredNext: body.answer === "refused" ? (body.declinePreference ?? null) : null,
        }),
      );
    },
  );

  /** POST /admin/reoffers/:reofferId/send: send the offer once the seller has agreed (RA6, RA8, RA9). */
  platform.post(
    "/reoffers/:reofferId/send",
    requireBuyerDefault,
    guards.requireStepUp,
    zValidator("param", reofferIdParamSchema),
    zValidator("json", sendReofferBodySchema),
    (c) =>
      respond(c, () =>
        reoffer.offer.send(staffActor(c), c.req.valid("param").reofferId, {
          days: c.req.valid("json").offerDays,
        }),
      ),
  );

  /** POST /admin/reoffers/:reofferId/withdraw: take back an offer that is still open. */
  platform.post(
    "/reoffers/:reofferId/withdraw",
    requireBuyerDefault,
    guards.requireStepUp,
    zValidator("param", reofferIdParamSchema),
    zValidator("json", withdrawReofferBodySchema),
    (c) =>
      respond(c, () =>
        reoffer.offer.withdraw(staffActor(c), c.req.valid("param").reofferId, {
          reason: c.req.valid("json").note,
        }),
      ),
  );

  /**
   * GET /admin/invoices/:invoiceId/reinvoice: whether a new invoice can be raised for a sale whose
   * invoice a credit note cancelled, and if not, why. Everyone who can read lots may ask, because
   * the lot page asks on every view; the service answers in full only for finance access (the
   * buyer's account, the money that arrived, the reason) and gives everyone else the state, `canAct:
   * false` and a done invoice's number.
   */
  platform.get(
    "/invoices/:invoiceId/reinvoice",
    requireLotsRead,
    zValidator("param", invoiceIdParamSchema),
    async (c) => {
      const result = await reoffer.reinvoice.status(
        {
          role: normalizeUserRoleOrClient(c.get("userRole")) as UserRole,
          staffRoles: c.get("userStaffRoles"),
        },
        c.req.valid("param").invoiceId,
      );
      return result.match(
        (data) => c.json({ data }),
        (e) =>
          c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, asHttpStatus(e.status)),
      );
    },
  );

  /**
   * POST /admin/invoices/:invoiceId/reinvoice: raise the one new invoice that follows a credited
   * invoice. Finance write, a recent sign-in (the step-up gate) and an Idempotency-Key.
   */
  platform.post(
    "/invoices/:invoiceId/reinvoice",
    requireReinvoice,
    guards.idempotent("invoice.reinvoice"),
    zValidator("param", invoiceIdParamSchema),
    zValidator("json", reinvoiceBodySchema),
    async (c) => {
      const result = await reoffer.reinvoice.reinvoice(
        staffActor(c),
        c.req.valid("param").invoiceId,
        {
          reason: c.req.valid("json").reason,
        },
      );
      return result.match(
        (data) => c.json({ data }),
        (e) =>
          c.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, asHttpStatus(e.status)),
      );
    },
  );
}
