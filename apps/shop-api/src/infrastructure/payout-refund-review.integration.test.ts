import { verifyBearerToken } from "@auction/auth/token-verifier";
import type { Database } from "@auction/db";
import {
  shopAdminAudit,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { shopDispute } from "@auction/db/schema";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import type { ShopStaffRole } from "@auction/shop-domain";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@auction/auth/token-verifier", () => ({
  verifyBearerToken: vi.fn(),
}));

import { createShopApiApp } from "../app.js";
import { createMinimalShopApiTestDeps } from "../test-app-deps.js";
import { ITEM_PENCE, type RefundWorld, createRefundWorld } from "../test-support/refund-world.js";
import { requireDefined } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createDrizzleAdminDetailReaders } from "./drizzle-admin-detail.repository.js";
import { createDrizzlePayoutRefundReviewReader } from "./drizzle-payout-refund-review.reader.js";
import { createDrizzleShopUnitOfWork } from "./drizzle-shop-transaction-effects.js";
import { createMarkPayoutPaidHandler } from "./handlers/admin/mark-payout-paid.handler.js";
import { createRequestRefundHandler } from "./handlers/admin/request-refund.handler.js";
import {
  type ReviewPayoutRefundHandlerCommand,
  createReviewPayoutRefundHandler,
} from "./handlers/admin/review-payout-refund.handler.js";
import { completeRefundFromWebhook } from "./handlers/webhooks/complete-refund.handler.js";

const REVIEWER = "finance-reviewer-1";

type Split = { artistPence: number; deliveryPence: number; goodwillPence: number };
const split = (artistPence: number, deliveryPence = 0, goodwillPence = 0): Split => ({
  artistPence,
  deliveryPence,
  goodwillPence,
});

describe.skipIf(!hasShopIntegrationDb)("staff review of a refund before the artist payout", () => {
  let ownerPool!: pg.Pool;
  let shopPool!: pg.Pool;
  let db!: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await Promise.allSettled([ownerPool.end(), shopPool.end()]);
  });

  const uow = () => createDrizzleShopUnitOfWork(db, "off");
  let keyCounter = 0;
  const nextKey = () => `review-key-${Date.now()}-${++keyCounter}`;

  /** A refund through LAX Admin that Stripe has reported back as `status`. */
  async function refund(
    world: RefundWorld,
    input: { amountPence: number; purpose?: "delivery"; reason?: "goodwill"; onLine?: boolean },
    status: "succeeded" | "pending" = "succeeded",
  ) {
    const result = await createRequestRefundHandler({ uow: uow() })({
      orderId: world.orderId,
      amountPence: input.amountPence,
      actorSubjectId: "staff-refunder",
      idempotencyKey: `req-${world.nextEventId()}`,
      ...(input.onLine === false || input.purpose === "delivery"
        ? {}
        : { orderLineId: world.lineId }),
      ...(input.purpose ? { purpose: input.purpose } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
    });
    await db
      .update(shopRefund)
      .set({ stripeRefundId: `re_${result.refundId}`, submittedAt: new Date() })
      .where(eq(shopRefund.id, result.refundId));
    if (status === "succeeded") await stripe(world, result.refundId, "succeeded");
    return result.refundId;
  }

  async function stripe(world: RefundWorld, refundId: string, status: "succeeded" | "failed") {
    const row = await world.refund(refundId);
    await completeRefundFromWebhook(
      db,
      {
        eventId: world.nextEventId(),
        stripeRefundId: row.stripeRefundId ?? `re_${refundId}`,
        paymentIntentId: world.paymentIntentId,
        amountPence: row.amountPence,
        status,
        shopRefundId: refundId,
        source: "refund.updated",
      },
      "off",
    );
  }

  /** A refund made in the Stripe dashboard: its purpose is not stated, so there is no default. */
  async function dashboardRefund(world: RefundWorld, amountPence: number) {
    const stripeRefundId = `re_dash_${world.nextEventId()}`;
    await completeRefundFromWebhook(
      db,
      {
        eventId: world.nextEventId(),
        stripeRefundId,
        paymentIntentId: world.paymentIntentId,
        amountPence,
        status: "succeeded",
        source: "refund.created",
      },
      "off",
    );
    const [row] = await db
      .select()
      .from(shopRefund)
      .where(eq(shopRefund.stripeRefundId, stripeRefundId));
    return requireDefined(row, "dashboard refund").id;
  }

  /** What the review dialog would send: the figures as the reviewer was shown them. */
  async function shown(world: RefundWorld, splits: Record<string, Split>, note?: string) {
    const payout = await world.payout();
    const rows = await world.adjustments();
    return {
      payoutId: world.payoutId,
      payoutVersion: payout.version,
      adjustments: rows
        .filter((row) => row.status === "to_review")
        .map((row) => ({
          adjustmentId: row.id,
          version: row.version,
          ...(splits[row.refundId] ??
            split(
              row.defaultArtistPence ?? 0,
              row.defaultDeliveryPence ?? 0,
              row.defaultGoodwillPence ?? 0,
            )),
        })),
      ...(note ? { note } : {}),
      actorSubjectId: REVIEWER,
    };
  }

  const review = (
    command: Omit<ReviewPayoutRefundHandlerCommand, "idempotencyKey">,
    key = nextKey(),
  ) => createReviewPayoutRefundHandler({ uow: uow() })({ ...command, idempotencyKey: key });

  const auditFor = (action: string, targetId: string) =>
    db
      .select()
      .from(shopAdminAudit)
      .where(and(eq(shopAdminAudit.action, action), eq(shopAdminAudit.targetId, targetId)));

  const markPaid = (payoutId: string) =>
    createMarkPayoutPaidHandler({ uow: uow() })({
      payoutId,
      paidReference: "bank-ref",
      actorSubjectId: "finance-payer",
      idempotencyKey: nextKey(),
    });

  describe("what the review dialog reads", () => {
    it("shows the figures and versions the review accepts back, and what was confirmed afterwards", async () => {
      const world = await createRefundWorld(db, "review-read");
      const reader = createDrizzlePayoutRefundReviewReader(db);
      const orders = createDrizzleAdminDetailReaders(db);
      await refund(world, { amountPence: 3_000, reason: "goodwill" });

      const before = await reader.getPayoutRefundReview(world.payoutId);
      expect(before).toMatchObject({
        payoutId: world.payoutId,
        payoutVersion: (await world.payout()).version,
        grossPence: ITEM_PENCE,
        deductionsPence: 0,
        refundedPence: 0,
        disputeOpen: false,
        artistRoomPence: ITEM_PENCE,
        holds: ["Refund review"],
      });
      expect(before.adjustments).toHaveLength(1);
      expect(before.adjustments[0]).toMatchObject({
        status: "to_review",
        sharePence: 3_000,
        refundPence: 3_000,
        reason: "goodwill",
        split: null,
        reviewedAt: null,
      });
      expect((await orders.getOrderDetail(world.orderId)).payoutsToReview).toEqual([
        { payoutId: world.payoutId, payeeName: before.payeeName },
      ]);

      // What it shows is what the review takes back.
      const shownBack = before.adjustments.map((row) => ({
        adjustmentId: row.adjustmentId,
        version: row.version,
        ...(row.defaultSplit ?? split(3_000)),
      }));
      const result = await review({
        payoutId: world.payoutId,
        payoutVersion: before.payoutVersion,
        adjustments: shownBack,
        actorSubjectId: REVIEWER,
      });
      expect(result.held).toBe(false);

      const after = await reader.getPayoutRefundReview(world.payoutId);
      expect(after.holds).toEqual([]);
      expect(after.adjustments[0]).toMatchObject({
        status: "reviewed",
        split: shownBack[0] && {
          artistPence: shownBack[0].artistPence,
          deliveryPence: shownBack[0].deliveryPence,
          goodwillPence: shownBack[0].goodwillPence,
        },
      });
      expect(after.adjustments[0]?.reviewedAt).toEqual(expect.any(String));
      expect((await orders.getOrderDetail(world.orderId)).payoutsToReview).toEqual([]);
    });
  });

  describe("confirm", () => {
    it("confirms the proposed split: the artist part comes off the net, the hold clears, the payout can be paid", async () => {
      const world = await createRefundWorld(db, "review-confirm");
      const refundId = await refund(world, { amountPence: 3_000 });
      expect(await world.heldForRefund()).toBe(true);
      await expect(markPaid(world.payoutId)).rejects.toMatchObject({
        code: SHOP_API_ERROR_CODES.CONFLICT,
      });

      const before = await world.payout();
      const result = await review(await shown(world, {}));

      expect(result).toEqual({
        payoutId: world.payoutId,
        status: "due",
        refundedPence: 3_000,
        netPence: ITEM_PENCE - 3_000,
        cancelled: false,
        owedBack: false,
        held: false,
      });
      const adjustment = requireDefined(await world.adjustmentFor(refundId), "adjustment");
      expect(adjustment).toMatchObject({
        status: "reviewed",
        artistPence: 3_000,
        deliveryPence: 0,
        goodwillPence: 0,
        reviewedBySubjectId: REVIEWER,
        reviewNote: null,
        version: 3,
      });
      expect(adjustment.reviewedAt).toBeInstanceOf(Date);
      expect(await world.payout()).toMatchObject({
        refundedPence: 3_000,
        netPence: ITEM_PENCE - 3_000,
        deductionsPence: 0,
        version: before.version + 1,
      });
      expect(await world.heldForRefund()).toBe(false);
      await expect(markPaid(world.payoutId)).resolves.toMatchObject({ status: "paid" });
    });

    it("a delivery refund is one press: £0.00 off the artist, the net is unchanged", async () => {
      const world = await createRefundWorld(db, "review-delivery");
      await refund(world, { amountPence: 1_200, purpose: "delivery" });
      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ refundedPence: 0, netPence: ITEM_PENCE, held: false });
      expect((await world.payout()).netPence).toBe(ITEM_PENCE);
    });

    it("writes the adjustment audit and the sentence on the order's timeline", async () => {
      const world = await createRefundWorld(db, "review-timeline");
      const refundId = await refund(world, { amountPence: 3_000 });
      const adjustment = requireDefined(await world.adjustmentFor(refundId), "adjustment");
      await review(await shown(world, {}));

      const [row] = await auditFor("refund_adjustment.reviewed", adjustment.id);
      expect(row).toMatchObject({ actorSubjectId: REVIEWER, capability: "payout.mark_paid" });
      expect(JSON.parse(requireDefined(row?.beforeJson, "before"))).toMatchObject({
        status: "to_review",
      });
      expect(JSON.parse(requireDefined(row?.afterJson, "after"))).toMatchObject({
        status: "reviewed",
        changed: false,
      });

      const detail = await createDrizzleAdminDetailReaders(db).getOrderDetail(world.orderId);
      const entry = detail.activity.find((item) => item.action === "refund_reviewed");
      expect(entry?.actorSubjectId).toBe(REVIEWER);
      expect(entry?.detail?.summary).toMatch(
        /^Refund reviewed: £30\.00 off .+'s payout, £0\.00 paid by LAX$/,
      );
    });
  });

  describe("edit with a reason", () => {
    it("moves part of an item refund to LAX, keeps the reason, and words it as a change on the timeline", async () => {
      const world = await createRefundWorld(db, "review-edit");
      const refundId = await refund(world, { amountPence: 3_000 });
      const result = await review(
        await shown(
          world,
          { [refundId]: split(1_000, 0, 2_000) },
          "Artist agreed to share the cost",
        ),
      );

      expect(result).toMatchObject({
        refundedPence: 1_000,
        netPence: ITEM_PENCE - 1_000,
        held: false,
      });
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "reviewed",
        artistPence: 1_000,
        goodwillPence: 2_000,
        defaultArtistPence: 3_000,
        reviewNote: "Artist agreed to share the cost",
      });
      const detail = await createDrizzleAdminDetailReaders(db).getOrderDetail(world.orderId);
      expect(
        detail.activity.find((item) => item.action === "refund_reviewed")?.detail?.summary,
      ).toMatch(
        /^Refund reviewed: £10\.00 off .+'s payout, £20\.00 paid by LAX with a change: Artist agreed to share the cost$/,
      );
    });

    it("refuses a change without a reason and saves nothing", async () => {
      const world = await createRefundWorld(db, "review-edit-no-reason");
      const refundId = await refund(world, { amountPence: 3_000 });
      await expect(
        review(await shown(world, { [refundId]: split(1_000, 0, 2_000) })),
      ).rejects.toMatchObject({ statusCode: 400, message: "Say why you changed the split." });
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "to_review",
        version: 2,
      });
      expect(await world.payout()).toMatchObject({ refundedPence: 0, netPence: ITEM_PENCE });
    });

    it("refuses a split that does not add up, and saves nothing", async () => {
      const world = await createRefundWorld(db, "review-edit-sum");
      const refundId = await refund(world, { amountPence: 3_000 });
      await expect(
        review(await shown(world, { [refundId]: split(1_000, 0, 1_000) }, "Because")),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: "The three parts must add up to £30.00.",
      });
      expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "to_review" });
    });

    it("a refund made in the Stripe dashboard has no default: the reviewer chooses, and needs no reason", async () => {
      const world = await createRefundWorld(db, "review-not-stated");
      const refundId = await dashboardRefund(world, 2_000);
      const row = requireDefined(await world.adjustmentFor(refundId), "adjustment");
      expect(row).toMatchObject({ status: "to_review", defaultArtistPence: null });

      const result = await review(await shown(world, { [refundId]: split(0, 0, 2_000) }));
      expect(result).toMatchObject({ refundedPence: 0, netPence: ITEM_PENCE, held: false });
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "reviewed",
        goodwillPence: 2_000,
      });
    });

    it("confirming artist parts that reach the sale price cancels the payout instead of releasing it", async () => {
      const world = await createRefundWorld(db, "review-cancel");
      const refundId = await dashboardRefund(world, ITEM_PENCE);
      const result = await review(await shown(world, { [refundId]: split(ITEM_PENCE) }));

      expect(result).toMatchObject({
        status: "cancelled",
        cancelled: true,
        refundedPence: ITEM_PENCE,
        netPence: 0,
        held: false,
      });
      expect(await world.payout()).toMatchObject({ status: "cancelled", blockedReason: "refund" });
    });
  });

  describe("conflict", () => {
    it("a payout version that has moved on returns 409 figures_changed and saves nothing", async () => {
      const world = await createRefundWorld(db, "review-stale-payout");
      const refundId = await refund(world, { amountPence: 3_000 });
      const command = await shown(world, {});
      await db
        .update(shopPayoutLedger)
        .set({ version: command.payoutVersion + 1 })
        .where(eq(shopPayoutLedger.id, world.payoutId));

      await expect(review(command)).rejects.toMatchObject({
        statusCode: 409,
        code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      });
      expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "to_review" });
      expect((await world.payout()).refundedPence).toBe(0);
    });

    it("a refund that arrived while the reviewer looked is never confirmed unseen", async () => {
      const world = await createRefundWorld(db, "review-new-refund");
      const first = await refund(world, { amountPence: 3_000 });
      const command = await shown(world, {});
      const second = await refund(world, { amountPence: 1_000 });

      await expect(review(command)).rejects.toMatchObject({
        statusCode: 409,
        code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      });
      expect(await world.adjustmentFor(first)).toMatchObject({ status: "to_review" });
      expect(await world.adjustmentFor(second)).toMatchObject({ status: "to_review" });

      // Reloaded, with both refunds in front of them, the reviewer can confirm.
      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ refundedPence: 4_000, held: false });
    });

    it("a refund someone else already reviewed returns 409, and the first review stands", async () => {
      const world = await createRefundWorld(db, "review-twice");
      const refundId = await refund(world, { amountPence: 3_000 });
      const command = await shown(world, {});
      await review(command);

      await expect(review(command)).rejects.toMatchObject({
        statusCode: 409,
        code: SHOP_API_ERROR_CODES.FIGURES_CHANGED,
      });
      expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "reviewed", version: 3 });
      expect((await world.payout()).refundedPence).toBe(3_000);
      expect(await auditFor("refund_reviewed", world.orderId)).toHaveLength(1);
    });

    it("a replay with the same idempotency key returns the first result and records one review", async () => {
      const world = await createRefundWorld(db, "review-replay");
      await refund(world, { amountPence: 3_000 });
      const command = await shown(world, {});
      const key = nextKey();
      const first = await review(command, key);
      const second = await review(command, key);

      expect(second).toEqual(first);
      expect(await auditFor("refund_reviewed", world.orderId)).toHaveLength(1);
      expect((await world.payout()).version).toBe(command.payoutVersion + 1);
    });

    it("two people confirming at once: one wins, the other gets 409", async () => {
      const world = await createRefundWorld(db, "review-race");
      await refund(world, { amountPence: 3_000 });
      const command = await shown(world, {});
      const outcomes = await Promise.allSettled([review(command), review(command)]);
      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
      const lost = outcomes.find((o) => o.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toMatchObject({ code: SHOP_API_ERROR_CODES.FIGURES_CHANGED });
      expect((await world.payout()).refundedPence).toBe(3_000);
    });

    it("a payout with no refund to review is a conflict, not a success", async () => {
      const world = await createRefundWorld(db, "review-nothing");
      await expect(
        review({
          payoutId: world.payoutId,
          payoutVersion: (await world.payout()).version,
          adjustments: [{ adjustmentId: crypto.randomUUID(), version: 1, ...split(0) }],
          actorSubjectId: REVIEWER,
        }),
      ).rejects.toMatchObject({ code: SHOP_API_ERROR_CODES.FIGURES_CHANGED });
    });

    it("an unknown payout is 404", async () => {
      await expect(
        review({
          payoutId: crypto.randomUUID(),
          payoutVersion: 1,
          adjustments: [{ adjustmentId: crypto.randomUUID(), version: 1, ...split(0) }],
          actorSubjectId: REVIEWER,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe("other holds", () => {
    it("another refund still in progress keeps the payout held after this one is reviewed", async () => {
      const world = await createRefundWorld(db, "review-other-pending");
      await refund(world, { amountPence: 3_000 });
      const pending = await refund(world, { amountPence: 1_000 }, "pending");

      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ refundedPence: 3_000, held: true });
      expect(await world.adjustmentFor(pending)).toMatchObject({ status: "waiting_for_refund" });
      expect(await world.heldForRefund()).toBe(true);
      await expect(markPaid(world.payoutId)).rejects.toMatchObject({
        code: SHOP_API_ERROR_CODES.CONFLICT,
      });
    });

    it("an open dispute: the review is saved, but the payout stays held until the dispute clears", async () => {
      const world = await createRefundWorld(db, "review-dispute");
      await refund(world, { amountPence: 3_000 });
      await db.insert(shopDispute).values({
        orderId: world.orderId,
        stripeDisputeId: `dp_${world.suffix}`,
        amountPence: 100,
      });

      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ refundedPence: 3_000, held: true });
      expect(await world.heldForRefund()).toBe(false);
      await expect(markPaid(world.payoutId)).rejects.toMatchObject({
        code: SHOP_API_ERROR_CODES.CONFLICT,
      });

      await db
        .update(shopDispute)
        .set({ status: "won", closedAt: new Date() })
        .where(eq(shopDispute.orderId, world.orderId));
      await expect(markPaid(world.payoutId)).resolves.toMatchObject({ status: "paid" });
    });

    it("a payout held for delivery stays held after the refund is reviewed", async () => {
      const world = await createRefundWorld(db, "review-possession", {
        payoutStatus: "pending_refund_period",
        blockedReason: "pending_possession",
      });
      await refund(world, { amountPence: 3_000 });
      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ held: true, refundedPence: 3_000 });
      expect(await world.payout()).toMatchObject({ blockedReason: "pending_possession" });
    });
  });

  describe("a payout that was already paid", () => {
    it("records the amount owed back, leaves the net it was paid at, and recovers nothing", async () => {
      const world = await createRefundWorld(db, "review-paid", { payoutStatus: "paid" });
      const refundId = await refund(world, { amountPence: 3_000 });
      expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "to_review" });

      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({
        status: "paid",
        owedBack: true,
        refundedPence: 0,
        netPence: ITEM_PENCE,
        held: false,
      });
      expect(await world.payout()).toMatchObject({
        status: "paid",
        blockedReason: "clawback",
        netPence: ITEM_PENCE,
        refundedPence: 0,
      });
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "reviewed",
        artistPence: 3_000,
      });
    });

    it("absorbs an artist part of £25.00 or less: reviewed, but nothing owed back", async () => {
      const world = await createRefundWorld(db, "review-paid-small", { payoutStatus: "paid" });
      await refund(world, { amountPence: 2_000 });
      const result = await review(await shown(world, {}));
      expect(result).toMatchObject({ owedBack: false });
      expect((await world.payout()).blockedReason).toBeNull();
    });

    it("lets finance move the whole refund to LAX, so nothing is owed back", async () => {
      const world = await createRefundWorld(db, "review-paid-lax", { payoutStatus: "paid" });
      const refundId = await refund(world, { amountPence: 3_000 });
      const result = await review(
        await shown(world, { [refundId]: split(0, 0, 3_000) }, "LAX absorbs it"),
      );
      expect(result.owedBack).toBe(false);
      // The refund's proposal had marked it owed back; confirming a LAX-borne split takes that off.
      expect((await world.payout()).blockedReason).toBeNull();
    });
  });

  describe("a second refund on a payout that was already paid", () => {
    it("refuses artist parts above what the first review left, and accepts them at it", async () => {
      const world = await createRefundWorld(db, "review-paid-second", { payoutStatus: "paid" });
      // £60.00 of the £80.00 sale comes off the artist in the first review.
      await refund(world, { amountPence: 6_000 });
      await review(await shown(world, {}));
      expect(await world.payout()).toMatchObject({ blockedReason: "clawback", refundedPence: 0 });

      // A second refund, whose artist part would take the artist £10.00 past the sale price.
      const second = await dashboardRefund(world, 3_000);
      await expect(
        review(await shown(world, { [second]: split(3_000) }, "Whole refund off the artist")),
      ).rejects.toMatchObject({ code: SHOP_API_ERROR_CODES.VALIDATION });
      expect(await world.adjustmentFor(second)).toMatchObject({ status: "to_review" });

      const result = await review(
        await shown(world, { [second]: split(2_000, 0, 1_000) }, "Up to what the sale leaves"),
      );
      expect(result).toMatchObject({ status: "paid", owedBack: true, netPence: ITEM_PENCE });
      expect(await world.adjustmentFor(second)).toMatchObject({
        status: "reviewed",
        artistPence: 2_000,
      });
      const reviewed = (await world.adjustments())
        .filter((row) => row.status === "reviewed")
        .reduce((sum, row) => sum + (row.artistPence ?? 0), 0);
      expect(reviewed).toBe(ITEM_PENCE);
    });

    it("keeps the owed-back mark a lost dispute set when a delivery refund moves nothing off the artist", async () => {
      const world = await createRefundWorld(db, "review-paid-lost-dispute", {
        payoutStatus: "paid",
      });
      await db.insert(shopDispute).values({
        orderId: world.orderId,
        stripeDisputeId: `dp_${world.suffix}`,
        amountPence: ITEM_PENCE,
        status: "lost",
        closedAt: new Date(),
      });
      await db
        .update(shopPayoutLedger)
        .set({ blockedReason: "clawback" })
        .where(eq(shopPayoutLedger.id, world.payoutId));

      await refund(world, { amountPence: 1_200, purpose: "delivery" });
      const result = await review(await shown(world, {}));

      expect(result).toMatchObject({ status: "paid", owedBack: false, netPence: ITEM_PENCE });
      expect(await world.payout()).toMatchObject({ status: "paid", blockedReason: "clawback" });
    });

    it("takes the mark off once neither a lost dispute nor a refund amount is owed", async () => {
      const world = await createRefundWorld(db, "review-paid-won-dispute", {
        payoutStatus: "paid",
      });
      await db.insert(shopDispute).values({
        orderId: world.orderId,
        stripeDisputeId: `dp_${world.suffix}`,
        amountPence: ITEM_PENCE,
        status: "won",
        closedAt: new Date(),
      });
      const refundId = await refund(world, { amountPence: 3_000 });
      expect((await world.payout()).blockedReason).toBe("clawback");
      await review(await shown(world, { [refundId]: split(0, 0, 3_000) }, "LAX absorbs it"));
      expect((await world.payout()).blockedReason).toBeNull();
    });
  });

  describe("permission and step-up, through the route", () => {
    async function buildApp(role: ShopStaffRole, authAgeSeconds = 0) {
      vi.mocked(verifyBearerToken).mockResolvedValue({
        subject: `${role}-subject`,
        payload: {
          scope: "shop.admin",
          acr: OIDC_ACR_SILVER,
          auth_time: Math.floor(Date.now() / 1000) - authAgeSeconds,
        },
      } as never);
      const base = createMinimalShopApiTestDeps();
      const deps = createMinimalShopApiTestDeps({
        env: { ...base.env, SHOP_ADMIN_ENABLED: true, SHOP_PAYOUTS_ENABLED: true },
        staffReader: {
          findActiveByIdentitySubject: async (subject: string) =>
            subject === `${role}-subject` ? { roles: [role], identitySubjectId: subject } : null,
          brokerCanAccessClientParty: async () => false,
        },
      });
      deps.admin.reviewPayoutRefund = createReviewPayoutRefundHandler({ uow: uow() });
      const app = createShopApiApp({ deps, logger: false });
      await app.ready();
      return app;
    }

    async function post(app: Awaited<ReturnType<typeof buildApp>>, world: RefundWorld) {
      const { payoutId, actorSubjectId: _actor, ...body } = await shown(world, {});
      return app.inject({
        method: "POST",
        url: `/admin/v1/payouts/${payoutId}/refund-review`,
        headers: {
          authorization: "Bearer admin-token-placeholder-minimum-length",
          "idempotency-key": nextKey(),
        },
        payload: body,
      });
    }

    it.each([
      ["operations", 403],
      ["catalogue_editor", 403],
      ["broker", 403],
      ["account_manager", 403],
    ] as const)("%s is refused (%i) and the payout is untouched", async (role, status) => {
      const world = await createRefundWorld(db, `review-perm-${role}`);
      const refundId = await refund(world, { amountPence: 3_000 });
      const app = await buildApp(role);
      const response = await post(app, world);
      expect(response.statusCode).toBe(status);
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "to_review",
        version: 2,
      });
      expect(await world.heldForRefund()).toBe(true);
      await app.close();
    });

    it("finance may review, and the review is recorded against the person", async () => {
      const world = await createRefundWorld(db, "review-perm-finance");
      const refundId = await refund(world, { amountPence: 3_000 });
      const app = await buildApp("finance");
      const response = await post(app, world);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ refundedPence: 3_000, held: false });
      expect(await world.adjustmentFor(refundId)).toMatchObject({
        status: "reviewed",
        reviewedBySubjectId: "finance-subject",
      });
      await app.close();
    });

    it("an old sign-in is asked to confirm it is them, and nothing is saved", async () => {
      const world = await createRefundWorld(db, "review-perm-stepup");
      const refundId = await refund(world, { amountPence: 3_000 });
      const app = await buildApp("finance", 3_600);
      const response = await post(app, world);
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe(SHOP_API_ERROR_CODES.STEP_UP_REQUIRED);
      expect(await world.adjustmentFor(refundId)).toMatchObject({ status: "to_review" });
      await app.close();
    });

    it("a stale review comes back as 409 shop.figures_changed", async () => {
      const world = await createRefundWorld(db, "review-perm-conflict");
      await refund(world, { amountPence: 3_000 });
      const app = await buildApp("finance");
      const stale = await shown(world, {});
      await db
        .update(shopPayoutRefundAdjustment)
        .set({ version: 9 })
        .where(eq(shopPayoutRefundAdjustment.payoutId, world.payoutId));
      const { payoutId, actorSubjectId: _actor, ...body } = stale;
      const response = await app.inject({
        method: "POST",
        url: `/admin/v1/payouts/${payoutId}/refund-review`,
        headers: {
          authorization: "Bearer admin-token-placeholder-minimum-length",
          "idempotency-key": nextKey(),
        },
        payload: body,
      });
      expect(response.statusCode).toBe(409);
      expect(response.json().code).toBe(SHOP_API_ERROR_CODES.FIGURES_CHANGED);
      await app.close();
    });
  });
});
