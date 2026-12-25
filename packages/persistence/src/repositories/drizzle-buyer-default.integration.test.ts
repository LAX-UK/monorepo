import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bid,
  bidIdentityDirectory,
  bidInvoice,
  buyerDefault,
  legalEntity,
  lot,
  lotFulfilment,
  payment,
  paymentGroup,
  paymentReminder,
  sourceOfFunds as sourceOfFundsCase,
  user,
} from "@auction/db/schema";
import { invoiceDueAt } from "@auction/domain";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuyerDefaultConflictError } from "../interfaces/buyer-default.js";
import { DrizzleAdminManualReviewPaymentReader } from "./drizzle-admin-manual-review-payment.reader.js";
import { DrizzleAdminWorkItemsReader } from "./drizzle-admin-work-items.reader.js";
import {
  DrizzleBuyerDefaultReader,
  DrizzleBuyerDefaultRepository,
} from "./drizzle-buyer-default.repository.js";
import { DrizzleLotTransitionRepository } from "./drizzle-lot-transition.repository.js";
import { DrizzlePaymentReminderStore } from "./drizzle-payment-reminder.store.js";
import { DrizzlePaymentRepository } from "./drizzle-payment.repository.js";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";
import { DrizzleSourceOfFundsSettlementReader } from "./drizzle-source-of-funds-settlement.reader.js";
import { DrizzleAccountPurchaseFactsReader } from "./drizzle-workspace-buying.readers.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("buyer default (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleBuyerDefaultReader(db);
  const repository = new DrizzleBuyerDefaultRepository(db);
  const reminders = new DrizzlePaymentReminderStore(db);
  const workItems = new DrizzleAdminWorkItemsReader(db);
  const purchases = new DrizzleAccountPurchaseFactsReader(db);
  const payouts = new DrizzlePayoutRepository(db);

  let groupId: string | null = null;
  const day = 86_400_000;
  const nowMs = Date.now();
  const buyerId = `bd-buyer-${randomUUID()}`;
  const rivalId = `bd-rival-${randomUUID()}`;
  const staffId = `bd-staff-${randomUUID()}`;
  const buyerEntity = randomUUID();
  const rivalEntity = randomUUID();
  const sellerEntity = randomUUID();
  const lots = {
    defaulted: randomUUID(),
    overdue: randomUUID(),
    notYetOverdue: randomUUID(),
    held: randomUUID(),
    /** Held for checks with nothing received: a default may cancel it. */
    heldUnpaid: randomUUID(),
    /** Held for checks with a charge recorded. */
    heldCharge: randomUUID(),
    /** Held for checks with part of a bank transfer received. */
    heldTransfer: randomUUID(),
    /** Held for checks: the succeeded intent was moved to review with no charge id. */
    heldMarker: randomUUID(),
    /** Held for checks with nothing received, but a member of a payment group whose other member is paid. */
    heldGroup: randomUUID(),
    /** Held for checks; a part bank transfer arrives on it later. */
    heldPartTransfer: randomUUID(),
    paid: randomUUID(),
    cancelledSale: randomUUID(),
    /** Raised just now: due days away, so no reminder step is open yet. */
    notYetOpen: randomUUID(),
    /** Raised long ago: every reminder window has closed, so it is not re-checked on every run. */
    stale: randomUUID(),
  };

  const wonLot = (id: string) => ({
    id,
    title: `Default ${id.slice(0, 4)}`,
    images: [],
    auctionType: "english" as const,
    startingPrice: "100.00",
    currentPrice: "1000.00",
    minBidIncrement: "10.00",
    startTime: new Date(nowMs - 20 * day),
    endTime: new Date(nowMs - 12 * day),
    status: "ended" as const,
    sellerLegalEntityId: sellerEntity,
    winnerId: buyerId,
    buyerLegalEntityId: buyerEntity,
  });

  const invoice = (
    lotId: string,
    status: "pending" | "captured" | "requires_manual_review" | "cancelled",
    raisedDaysAgo: number,
    money: {
      stripeChargeId?: string;
      transferReceivedPence?: number;
      stripePaymentIntentId?: string;
      heldMoneyReceivedAt?: Date;
    } = {},
  ) => ({
    lotId,
    buyerId,
    buyerLegalEntityId: buyerEntity,
    sellerLegalEntityId: sellerEntity,
    amount: "1200.00",
    platformFee: "100.00",
    status,
    // A captured payment is backed by a charge, as a real one is.
    ...(status === "captured" ? { stripeChargeId: `ch_${lotId}` } : {}),
    ...money,
    createdAt: new Date(nowMs - raisedDaysAgo * day),
  });

  const defaultInput = (paymentId: string | null, lotId = lots.defaulted) => ({
    lotId,
    buyerId,
    buyerLegalEntityId: buyerEntity,
    sellerLegalEntityId: sellerEntity,
    paymentId,
    hammerPrice: "1000.00",
    wonAt: new Date(nowMs - 12 * day),
    reason: "No payment after two reminders",
    outcome: "returned_to_inventory" as const,
    buyerRestricted: false,
    actorUserId: staffId,
  });

  beforeAll(async () => {
    for (const id of [buyerId, rivalId, staffId]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db
        .insert(bidIdentityDirectory)
        .values({
          subjectId: id,
          email: `${id}@integration.test`,
          name: id,
          identityCreatedAt: new Date(),
        })
        .onConflictDoNothing();
    }
    for (const [id, kind, subkind] of [
      [buyerEntity, "individual", "private_collector"],
      [rivalEntity, "individual", "private_collector"],
      [sellerEntity, "organisation", "gallery"],
    ] as const) {
      await db.insert(legalEntity).values({
        id,
        displayName: `Entity ${id.slice(0, 4)}`,
        kind,
        subkind,
        createdByUserId: staffId,
        status: "approved",
      });
    }
    await db.insert(lot).values(Object.values(lots).map(wonLot));
    await db.insert(bid).values([
      {
        lotId: lots.defaulted,
        bidderId: buyerId,
        buyerLegalEntityId: buyerEntity,
        amount: "1000.00",
        isWinning: true,
      },
      {
        lotId: lots.defaulted,
        bidderId: rivalId,
        buyerLegalEntityId: rivalEntity,
        amount: "900.00",
      },
    ]);
    // Each payment settles a stored invoice, raised when the payment was.
    for (const row of [
      invoice(lots.defaulted, "pending", 8),
      invoice(lots.overdue, "pending", 9),
      invoice(lots.notYetOverdue, "pending", 7),
      invoice(lots.held, "requires_manual_review", 9),
      invoice(lots.heldUnpaid, "requires_manual_review", 9),
      invoice(lots.heldCharge, "requires_manual_review", 9, { stripeChargeId: "ch_held_charge" }),
      invoice(lots.heldTransfer, "requires_manual_review", 9, { transferReceivedPence: 50_000 }),
      invoice(lots.heldMarker, "requires_manual_review", 9, {
        stripePaymentIntentId: "pi_held_marker",
        heldMoneyReceivedAt: new Date(nowMs - day),
      }),
      invoice(lots.heldGroup, "requires_manual_review", 9),
      invoice(lots.heldPartTransfer, "requires_manual_review", 9, {
        stripePaymentIntentId: "pi_held_part",
      }),
      invoice(lots.paid, "captured", 9),
      invoice(lots.cancelledSale, "cancelled", 9),
      invoice(lots.notYetOpen, "pending", 0),
      invoice(lots.stale, "pending", 20),
    ]) {
      const [stored] = await db
        .insert(bidInvoice)
        .values({
          lotId: row.lotId,
          buyerLegalEntityId: row.buyerLegalEntityId,
          sellerLegalEntityId: row.sellerLegalEntityId,
          totalPence: 120_000,
          raisedAt: row.createdAt,
          dueAt: invoiceDueAt(row.createdAt),
        })
        .returning({ id: bidInvoice.id });
      await db.insert(payment).values({ ...row, invoiceId: stored?.id });
    }
    // "Pay several": the paid invoice and the held one were checked out together.
    const [group] = await db
      .insert(paymentGroup)
      .values({
        buyerLegalEntityId: buyerEntity,
        totalAmount: "2400.00",
        checkoutRail: "card",
        status: "paid",
      })
      .returning({ id: paymentGroup.id });
    groupId = group?.id ?? null;
    await db
      .update(payment)
      .set({ paymentGroupId: groupId })
      .where(inArray(payment.lotId, [lots.paid, lots.heldGroup]));
    await db.insert(lotFulfilment).values([
      { lotId: lots.defaulted, status: "awaiting_payment" },
      { lotId: lots.cancelledSale, status: "cancelled" },
    ]);
  });

  afterAll(async () => {
    const lotIds = Object.values(lots);
    await db.delete(buyerDefault).where(inArray(buyerDefault.lotId, lotIds));
    await db.delete(lotFulfilment).where(inArray(lotFulfilment.lotId, lotIds));
    await db.delete(payment).where(inArray(payment.lotId, lotIds));
    await db.delete(bidInvoice).where(inArray(bidInvoice.lotId, lotIds));
    if (groupId) await db.delete(paymentGroup).where(eq(paymentGroup.id, groupId));
    await db.delete(sourceOfFundsCase).where(eq(sourceOfFundsCase.userId, buyerId));
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [buyerEntity, rivalEntity, sellerEntity]));
    await db
      .delete(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, [buyerId, rivalId, staffId]));
    await db.delete(user).where(inArray(user.id, [buyerId, rivalId, staffId]));
  });

  const paymentOf = async (lotId: string) =>
    (await db.select().from(payment).where(eq(payment.lotId, lotId)))[0];

  describe("overdue payments in the work inbox", () => {
    it("lists an unpaid won lot from the day after its due date, and no sooner", async () => {
      const rows = await workItems.listOverduePayments(100, new Date());
      const ids = rows.map((r) => r.sourceId);
      expect(ids).toContain(lots.overdue);
      expect(ids).not.toContain(lots.notYetOverdue);
    });

    it("leaves out payments held for our own checks, paid lots and cancelled sales", async () => {
      const ids = (await workItems.listOverduePayments(100, new Date())).map((r) => r.sourceId);
      expect(ids).not.toContain(lots.held);
      expect(ids).not.toContain(lots.paid);
      expect(ids).not.toContain(lots.cancelledSale);
    });

    it("links to the lot and says who owes what", async () => {
      const row = (await workItems.listOverduePayments(100, new Date())).find(
        (r) => r.sourceId === lots.overdue,
      );
      expect(row?.kind).toBe("payment_overdue");
      expect(row?.href).toBe(`/admin/lots/${lots.overdue}`);
      expect(row?.subtitle).toContain("£1,200.00");
    });
  });

  describe("payment reminders", () => {
    it("lists unpaid invoices and takes each step once", async () => {
      const candidates = await reminders.listCandidates(500);
      const ids = candidates.map((c) => c.lotId);
      expect(ids).toContain(lots.overdue);
      expect(ids).not.toContain(lots.paid);
      expect(ids).not.toContain(lots.cancelledSale);
      // An invoice whose first step has not opened is not re-checked on every run.
      expect(ids).not.toContain(lots.notYetOpen);
      // One whose last step closed days ago has nothing left to send, so it cannot starve the batch.
      expect(ids).not.toContain(lots.stale);
      expect(ids).toContain(lots.notYetOverdue);

      const overdue = candidates.find((c) => c.lotId === lots.overdue);
      const paymentId = overdue?.paymentId ?? "";
      expect(await reminders.claim(paymentId, "before_due")).toBe(true);
      expect(await reminders.claim(paymentId, "before_due")).toBe(false);
      const again = (await reminders.listCandidates(500)).find((c) => c.paymentId === paymentId);
      expect(again?.sentSteps).toEqual(["before_due"]);

      await reminders.release(paymentId, "before_due");
      expect(await reminders.claim(paymentId, "before_due")).toBe(true);
      await db.delete(paymentReminder).where(eq(paymentReminder.paymentId, paymentId));
    });
  });

  describe("payment reminders above the online limit", () => {
    it("never remind about an invoice no online payment can take", async () => {
      // The fixture invoices are £1,200; a limit of £1,000 puts them all above it.
      const capped = new DrizzlePaymentReminderStore(db, 1_000);
      const ids = (await capped.listCandidates(500)).map((c) => c.lotId);
      expect(ids).not.toContain(lots.overdue);
      expect(ids).not.toContain(lots.notYetOverdue);
    });
  });

  describe("recording a buyer default", () => {
    it("reads the lot, its invoice and the other bidders", async () => {
      const facts = await reader.readFacts(lots.defaulted);
      expect(facts?.lot.status).toBe("ended");
      expect(facts?.payment?.status).toBe("pending");
      expect(facts?.fulfilmentStatus).toBe("awaiting_payment");
      expect(facts?.bids.map((b) => b.legalEntityId).sort()).toEqual(
        [buyerEntity, rivalEntity].sort(),
      );
    });

    it("voids the invoice without deleting it, cancels the sale and takes the winner off the lot", async () => {
      const original = await paymentOf(lots.defaulted);
      await db.transaction(async (tx) => {
        await repository.record(tx as never, defaultInput(original?.id ?? null));
        await new DrizzleLotTransitionRepository().resetLotForInventoryReturn(
          tx as never,
          lots.defaulted,
          "ended",
        );
      });

      const voided = await paymentOf(lots.defaulted);
      expect(voided?.id).toBe(original?.id);
      expect(voided?.status).toBe("cancelled");

      // The stored invoice is voided with its payment, not deleted.
      const [voidedInvoice] = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.id, original?.invoiceId as string));
      expect(voidedInvoice?.voidedAt).toBeInstanceOf(Date);

      const [fulfilment] = await db
        .select()
        .from(lotFulfilment)
        .where(eq(lotFulfilment.lotId, lots.defaulted));
      expect(fulfilment?.status).toBe("cancelled");

      const [after] = await db.select().from(lot).where(eq(lot.id, lots.defaulted));
      expect(after?.status).toBe("draft");
      expect(after?.winnerId).toBeNull();
      expect(after?.buyerLegalEntityId).toBeNull();

      const bids = await db.select().from(bid).where(eq(bid.lotId, lots.defaulted));
      expect(bids).toHaveLength(2);
      expect(bids.every((b) => !b.isWinning)).toBe(true);

      const [record] = await db
        .select()
        .from(buyerDefault)
        .where(eq(buyerDefault.lotId, lots.defaulted));
      expect(record).toMatchObject({
        paymentId: original?.id,
        reason: "No payment after two reminders",
        outcome: "returned_to_inventory",
        actorUserId: staffId,
      });
    });

    it("creates no seller payout for a voided sale", async () => {
      const unlinked = await payouts.findUnlinkedCapturedPayments(sellerEntity);
      const voided = await paymentOf(lots.defaulted);
      expect(unlinked.map((p) => p.id)).not.toContain(voided?.id);
      // The paid lot, by contrast, is waiting to be paid out.
      const paid = await paymentOf(lots.paid);
      expect(unlinked.map((p) => p.id)).toContain(paid?.id);
    });

    it("keeps the purchase on the buyer's list as a cancelled sale, never as owed", async () => {
      const rows = await purchases.list({
        legalEntityId: buyerEntity,
        memberUserId: null,
        limit: 50,
        offset: 0,
      });
      const row = rows.find((r) => r.lotId === lots.defaulted);
      expect(row?.fulfilment?.status).toBe("cancelled");
      expect(row?.hammerPrice).toBe("1000.00");
      expect(row?.payment?.status).toBe("cancelled");
      // A lot that is still won appears once; the defaulted one adds exactly one row.
      expect(rows.filter((r) => r.lotId === lots.defaulted)).toHaveLength(1);
    });

    it("says the invoice was voided, so it is never reinstated", async () => {
      const voided = await paymentOf(lots.defaulted);
      expect(await repository.isVoided(voided?.id ?? "")).toBe(true);
      const other = await paymentOf(lots.overdue);
      expect(await repository.isVoided(other?.id ?? "")).toBe(false);
    });

    describe("a payment held for checks", () => {
      const REPEATABLE = { isolationLevel: "repeatable read" } as const;
      const rollback = new Error("rollback");
      const manualReview = new DrizzleAdminManualReviewPaymentReader(db);
      const sourceOfFunds = new DrizzleSourceOfFundsSettlementReader(db);

      it("reads whether any money was received on it", async () => {
        expect((await reader.readFacts(lots.heldUnpaid))?.payment?.moneyReceived).toBe(false);
        expect((await reader.readFacts(lots.heldCharge))?.payment?.moneyReceived).toBe(true);
        expect((await reader.readFacts(lots.heldTransfer))?.payment?.moneyReceived).toBe(true);
        expect((await reader.readFacts(lots.paid))?.payment?.moneyReceived).toBe(true);
        expect((await reader.readFacts(lots.overdue))?.payment?.moneyReceived).toBe(false);
      });

      it("cancels it when no money was received, and it leaves every manual-review reader", async () => {
        const held = await paymentOf(lots.heldUnpaid);
        let before = 0;
        let after = 0;
        await expect(
          db.transaction(async (tx) => {
            const reviewCount = async () =>
              await new DrizzleAdminManualReviewPaymentReader(
                tx as never,
              ).countManualReviewPayments();
            before = await reviewCount();
            await repository.record(tx as never, defaultInput(held?.id ?? null, lots.heldUnpaid));
            after = await reviewCount();
            const [row] = await tx
              .select()
              .from(payment)
              .where(eq(payment.id, held?.id ?? ""));
            expect(row?.status).toBe("cancelled");
            throw rollback;
          }, REPEATABLE),
        ).rejects.toBe(rollback);
        expect(after).toBe(before - 1);
        // The sentinel rolled everything back: the payment is held again.
        expect((await paymentOf(lots.heldUnpaid))?.status).toBe("requires_manual_review");
      });

      it("no longer lists the payment for review or counts it against the buyer's settlement", async () => {
        const held = await paymentOf(lots.heldUnpaid);
        expect(
          (await manualReview.listManualReviewPaymentRows()).map((r) => r.paymentId),
        ).toContain(held?.id);
        expect(
          (await sourceOfFunds.fetchBlockedPaymentsForBuyer(buyerId)).map((r) => r.lotId),
        ).toContain(lots.heldUnpaid);
        // The buyer's open source-of-funds case: it gets a note and stays pending.
        await db.insert(sourceOfFundsCase).values({
          userId: buyerId,
          trigger: "threshold",
          thresholdAmount: "10000.00",
          exposureAmount: "12000.00",
        });
        let result: Awaited<ReturnType<typeof repository.record>> | undefined;
        await db.transaction(async (tx) => {
          result = await repository.record(
            tx as never,
            defaultInput(held?.id ?? null, lots.heldUnpaid),
          );
        });
        expect(result?.paymentStatusBefore).toBe("requires_manual_review");
        expect((await paymentOf(lots.heldUnpaid))?.status).toBe("cancelled");
        const [sofCase] = await db
          .select()
          .from(sourceOfFundsCase)
          .where(eq(sourceOfFundsCase.userId, buyerId));
        expect(sofCase?.status).toBe("pending");
        expect(sofCase?.reviewedAt).toBeNull();
        expect(sofCase?.triageNotes).toContain(held?.id ?? "missing");
        expect(sofCase?.triageNotes).toContain("close it deliberately");
        expect(
          (await manualReview.listManualReviewPaymentRows()).map((r) => r.paymentId),
        ).not.toContain(held?.id);
        expect(
          (await sourceOfFunds.fetchBlockedPaymentsForBuyer(buyerId)).map((r) => r.lotId),
        ).not.toContain(lots.heldUnpaid);
        const active = await sourceOfFunds.fetchActivePaymentSettlementRows(buyerId);
        expect(active.map((r) => r.paymentId)).not.toContain(held?.id);
      });

      it("reads money as received when the held row carries the marker but no charge id", async () => {
        const row = await paymentOf(lots.heldMarker);
        expect(row?.stripePaymentIntentId).toBe("pi_held_marker");
        expect(row?.stripeChargeId).toBeNull();
        expect((await reader.readFacts(lots.heldMarker))?.payment?.moneyReceived).toBe(true);
      });

      it("reads money as received while the payment group is not cancelled", async () => {
        expect((await reader.readFacts(lots.heldGroup))?.payment?.moneyReceived).toBe(true);
      });

      it("refuses a held group member unless its group is cancelled, even when every invoice is in review", async () => {
        const held = await paymentOf(lots.heldGroup);
        const other = await paymentOf(lots.paid);
        const originalOther = other?.status;
        // Every invoice of the group is held for review: none is "paid", yet the group's money
        // arrived (or is arriving) as one payment.
        await db
          .update(payment)
          .set({ status: "requires_manual_review" })
          .where(eq(payment.id, other?.id ?? ""));
        try {
          for (const status of ["processing", "paid", "open"]) {
            await db
              .update(paymentGroup)
              .set({ status })
              .where(eq(paymentGroup.id, groupId ?? ""));
            expect((await reader.readFacts(lots.heldGroup))?.payment?.moneyReceived).toBe(true);
            await expect(
              db.transaction((tx) =>
                repository.record(tx as never, defaultInput(held?.id ?? null, lots.heldGroup)),
              ),
            ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
            expect((await paymentOf(lots.heldGroup))?.status).toBe("requires_manual_review");
          }
          // Only a cancelled group lets the member be cancelled on its own.
          await db
            .update(paymentGroup)
            .set({ status: "cancelled" })
            .where(eq(paymentGroup.id, groupId ?? ""));
          expect((await reader.readFacts(lots.heldGroup))?.payment?.moneyReceived).toBe(false);
          await expect(
            db.transaction(async (tx) => {
              await repository.record(tx as never, defaultInput(held?.id ?? null, lots.heldGroup));
              throw rollback;
            }, REPEATABLE),
          ).rejects.toBe(rollback);
        } finally {
          await db
            .update(payment)
            .set({ status: originalOther ?? "captured" })
            .where(eq(payment.id, other?.id ?? ""));
          await db
            .update(paymentGroup)
            .set({ status: "paid" })
            .where(eq(paymentGroup.id, groupId ?? ""));
        }
      });

      it("records the marker when money is applied to a held row, with or without a charge id", async () => {
        const repo = new DrizzlePaymentRepository(db);
        const row = await paymentOf(lots.heldPartTransfer);
        expect(row?.heldMoneyReceivedAt).toBeNull();
        expect(
          await repo.applyHeldMoneyInTransaction(db, row?.id ?? "", {
            stripePaymentIntentId: "pi_held_part",
            stripeChargeId: null,
          }),
        ).toBe(true);
        const after = await paymentOf(lots.heldPartTransfer);
        expect(after?.stripeChargeId).toBeNull();
        expect(after?.heldMoneyReceivedAt).toBeInstanceOf(Date);
        expect((await reader.readFacts(lots.heldPartTransfer))?.payment?.moneyReceived).toBe(true);
        // Reset for the transfer test below.
        await db
          .update(payment)
          .set({ heldMoneyReceivedAt: null })
          .where(eq(payment.id, row?.id ?? ""));
      });

      it("records a part bank transfer on a held invoice, and the default is then refused", async () => {
        const repo = new DrizzlePaymentRepository(db);
        const held = await paymentOf(lots.heldPartTransfer);
        expect((await reader.readFacts(lots.heldPartTransfer))?.payment?.moneyReceived).toBe(false);
        expect(
          await repo.recordTransferReceivedInTransaction(
            db,
            held?.id ?? "",
            40_000,
            "pi_held_part",
          ),
        ).toBe(true);
        // A notice for another intent is not recorded against the held invoice.
        expect(
          await repo.recordTransferReceivedInTransaction(db, held?.id ?? "", 90_000, "pi_other"),
        ).toBe(false);
        const after = await paymentOf(lots.heldPartTransfer);
        expect(after?.status).toBe("requires_manual_review");
        expect(after?.transferReceivedPence).toBe(40_000);
        expect(after?.heldMoneyReceivedAt).toBeInstanceOf(Date);
        expect((await reader.readFacts(lots.heldPartTransfer))?.payment?.moneyReceived).toBe(true);
        await expect(
          db.transaction((tx) =>
            repository.record(tx as never, defaultInput(held?.id ?? null, lots.heldPartTransfer)),
          ),
        ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
        expect((await paymentOf(lots.heldPartTransfer))?.status).toBe("requires_manual_review");
      });

      it.each([["heldCharge"], ["heldTransfer"], ["heldMarker"], ["heldGroup"]] as const)(
        "refuses when money was received (%s) and leaves it held",
        async (key) => {
          const held = await paymentOf(lots[key]);
          await expect(
            db.transaction((tx) =>
              repository.record(tx as never, defaultInput(held?.id ?? null, lots[key])),
            ),
          ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
          expect((await paymentOf(lots[key]))?.status).toBe("requires_manual_review");
        },
      );

      it("re-checks under the lock: money that lands after the facts were read blocks the default", async () => {
        const held = await paymentOf(lots.heldTransfer);
        // A held payment that looked unpaid when read: the earlier read must not be trusted.
        await db
          .update(payment)
          .set({ transferReceivedPence: 0 })
          .where(eq(payment.id, held?.id ?? ""));
        expect((await reader.readFacts(lots.heldTransfer))?.payment?.moneyReceived).toBe(false);
        await db
          .update(payment)
          .set({ transferReceivedPence: 50_000 })
          .where(eq(payment.id, held?.id ?? ""));
        await expect(
          db.transaction((tx) =>
            repository.record(tx as never, defaultInput(held?.id ?? null, lots.heldTransfer)),
          ),
        ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
        expect((await paymentOf(lots.heldTransfer))?.status).toBe("requires_manual_review");
        const [stillWon] = await db.select().from(lot).where(eq(lot.id, lots.heldTransfer));
        expect(stillWon?.winnerId).toBe(buyerId);
      });
    });

    it("refuses to void a payment that has been paid in the meantime", async () => {
      const paid = await paymentOf(lots.paid);
      await expect(
        db.transaction((tx) =>
          repository.record(tx as never, defaultInput(paid?.id ?? null, lots.paid)),
        ),
      ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
      expect((await paymentOf(lots.paid))?.status).toBe("captured");
    });

    it("refuses when the lot is no longer won by that buyer", async () => {
      await expect(
        db.transaction((tx) => repository.record(tx as never, defaultInput(null, lots.defaulted))),
      ).rejects.toBeInstanceOf(BuyerDefaultConflictError);
    });

    it("records one default per invoice", async () => {
      const original = await paymentOf(lots.defaulted);
      const rows = await db
        .select()
        .from(buyerDefault)
        .where(and(eq(buyerDefault.paymentId, original?.id ?? "")));
      expect(rows).toHaveLength(1);
    });
  });
});
