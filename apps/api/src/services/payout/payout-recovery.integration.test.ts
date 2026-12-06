import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  legalEntity,
  payout,
  payoutDisbursement,
  payoutDisbursementReversal,
  payoutLine,
  payoutRecovery,
  payoutReversalRequest,
} from "@auction/db/schema";
import { TRANSFER_OUTCOME_UNKNOWN_PREFIX } from "@auction/domain";
import { type PayoutRecoveryDeps, PayoutRecoveryService } from "@auction/finance-runtime";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import {
  DrizzlePayoutRecoveryRepository,
  DrizzlePayoutRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import type { PayoutServiceDeps } from "./payout-helpers.js";
import { recordTransferReversals } from "./payout-reversals.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

type Published = { eventType: string; payload: Record<string, unknown> };

/**
 * Stripe reversals of a seller's transfers and money recovered from sellers, against a real
 * database: each reversal is recorded once by its ID, partial reversals add up, and what the seller
 * owes is cleared by credit lines on their one open payout, in the one lock order.
 */
describe.skipIf(!HAS_DB)("transfer reversals and recoveries (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const runner = new DrizzleTransactionRunner(db);
  // The service runs as the Bid API does, under its own grants: a write the role may not make fails.
  const apiRunner: ITransactionRunner = {
    runInTransaction: (fn) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`set local role api_app`);
        return fn(tx);
      }),
  };
  const published: Published[] = [];
  const deps: PayoutRecoveryDeps = {
    transactionRunner: apiRunner,
    domainEventSink: {
      withTx: () => ({
        publish: async (event) => {
          published.push({ eventType: event.eventType, payload: event.payload });
        },
      }),
    },
    payoutRepoForTx: (tx) => new DrizzlePayoutRepository(tx),
    recoveryRepoForTx: (tx) => new DrizzlePayoutRecoveryRepository(tx),
  };
  const service = new PayoutRecoveryService(deps);
  const repo = new DrizzlePayoutRepository(db);

  const run = randomUUID().slice(0, 8);
  const userId = `recovery-${run}`;
  const entityIds: string[] = [];

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: userId, name: userId, email: `${userId}@integration.test` },
    ]);
  });

  afterAll(async () => {
    if (entityIds.length > 0) {
      const payouts = db
        .select({ id: payout.id })
        .from(payout)
        .where(inArray(payout.legalEntityId, entityIds));
      const disbursements = db
        .select({ id: payoutDisbursement.id })
        .from(payoutDisbursement)
        .where(inArray(payoutDisbursement.payoutId, payouts));
      await db
        .delete(payoutReversalRequest)
        .where(inArray(payoutReversalRequest.disbursementId, disbursements));
      await db
        .delete(payoutDisbursementReversal)
        .where(inArray(payoutDisbursementReversal.disbursementId, disbursements));
      await db.delete(payoutRecovery).where(inArray(payoutRecovery.legalEntityId, entityIds));
      await db.delete(payoutDisbursement).where(inArray(payoutDisbursement.payoutId, payouts));
      await db.delete(payoutLine).where(inArray(payoutLine.heldLegalEntityId, entityIds));
      await db.delete(payout).where(inArray(payout.legalEntityId, entityIds));
      await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
    }
    await deleteIdentityUserFixtures(db, [userId]);
  });

  async function newSeller(): Promise<string> {
    const id = randomUUID();
    entityIds.push(id);
    await db.insert(legalEntity).values({
      id,
      displayName: `Recovery ${id.slice(0, 4)}`,
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: userId,
      status: "approved",
    });
    return id;
  }

  /** A payout of the seller with its figures; `net` is its gross (no fees). */
  async function newPayout(
    seller: string,
    status: "scheduled" | "paid",
    net: string,
    extra: { failureReason?: string; stripeTransferId?: string } = {},
  ): Promise<string> {
    const id = randomUUID();
    await db.insert(payout).values({
      id,
      legalEntityId: seller,
      periodStart: new Date("2026-11-01T00:00:00Z"),
      periodEnd: new Date("2026-11-30T00:00:00Z"),
      grossAmount: net,
      platformFee: "0.00",
      stripeFee: "0.00",
      netAmount: net,
      status,
      ...extra,
    });
    return id;
  }

  /** What the seller owes: a refund after payout, as a negative line on their open payout. */
  async function openPayoutOwing(seller: string, owedPounds: string): Promise<string> {
    const id = await newPayout(seller, "scheduled", `-${owedPounds}`);
    await db.insert(payoutLine).values({
      payoutId: id,
      paymentId: null,
      amount: `-${owedPounds}`,
      kind: "refund",
      createdByUserId: userId,
      note: "Refund after payout",
    });
    return id;
  }

  async function transfer(payoutId: string, amountMinor: number, id = `tr_${randomUUID()}`) {
    const [row] = await db
      .insert(payoutDisbursement)
      .values({ payoutId, method: "stripe", status: "created", amountMinor, stripeTransferId: id })
      .returning();
    return { disbursementId: row?.id ?? "", stripeTransferId: id };
  }

  async function reversedMinor(disbursementId: string): Promise<number> {
    const [row] = await db
      .select({ reversed: payoutDisbursement.reversedAmountMinor })
      .from(payoutDisbursement)
      .where(eq(payoutDisbursement.id, disbursementId));
    return row?.reversed ?? -1;
  }

  async function figures(payoutId: string) {
    const [row] = await db.select().from(payout).where(eq(payout.id, payoutId));
    const lines = await repo.listLines(payoutId);
    return {
      status: row?.status,
      net: row?.netAmount,
      credits: lines.filter((l) => l.kind === "recovery").map((l) => l.amount),
    };
  }

  const reversal = (
    id: string,
    amountMinor: number,
    extra: { created?: number; requestId?: string } = {},
  ) => ({
    id,
    amountMinor,
    ...extra,
  });

  async function heldFor(seller: string) {
    return await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seller));
  }

  describe("a transfer reversed in part, then again", () => {
    it("records each reversal once, adds them up and leaves the payout paid", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "500.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      const first = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 500_000,
        reversals: [reversal(`trr_${run}_a1`, 30_000)],
        stripeEventId: "evt_a1",
      });
      expect(first).toMatchObject({ state: "recorded", becameReversed: false });
      expect(await reversedMinor(t.disbursementId)).toBe(30_000);
      expect(await figures(paid)).toMatchObject({ status: "paid" });
      expect(await figures(open)).toMatchObject({ net: "-200.00", credits: ["300.00"] });

      const second = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 500_000,
        // Stripe lists every reversal on the transfer; the first is already recorded.
        reversals: [reversal(`trr_${run}_a1`, 30_000), reversal(`trr_${run}_a2`, 20_000)],
        stripeEventId: "evt_a2",
      });
      expect(second).toMatchObject({ state: "recorded", becameReversed: false });
      if (second.state === "recorded")
        expect(second.recorded.map((r) => r.id)).toEqual([`trr_${run}_a2`]);
      expect(await reversedMinor(t.disbursementId)).toBe(50_000);
      expect(await figures(paid)).toMatchObject({ status: "paid" });
      const after = await figures(open);
      expect(after.net).toBe("0.00");
      expect([...after.credits].sort()).toEqual(["200.00", "300.00"]);
    });

    it("adds nothing when the same reversal is reported again, under the same or a different event", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "1000.00");
      const t = await transfer(paid, 100_000);
      const input = {
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 100_000,
        reversals: [reversal(`trr_${run}_b1`, 30_000)],
      };
      await service.recordTransferReversals({ ...input, stripeEventId: "evt_b1" });
      const sameEvent = await service.recordTransferReversals({
        ...input,
        stripeEventId: "evt_b1",
      });
      const otherEvent = await service.recordTransferReversals({
        ...input,
        stripeEventId: "evt_b1_again",
      });

      for (const replay of [sameEvent, otherEvent]) {
        expect(replay).toMatchObject({ state: "recorded", recorded: [], becameReversed: false });
      }
      expect(await reversedMinor(t.disbursementId)).toBe(30_000);
      expect(await figures(open)).toMatchObject({ net: "0.00", credits: ["300.00"] });
      const rows = await db
        .select()
        .from(payoutDisbursementReversal)
        .where(eq(payoutDisbursementReversal.disbursementId, t.disbursementId));
      expect(rows).toHaveLength(1);
    });

    it("adds nothing when a reversal is reported after the payout that took its credit was paid", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "1000.00");
      const t = await transfer(paid, 100_000);
      const input = {
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 100_000,
        reversals: [reversal(`trr_${run}_c1`, 30_000)],
        stripeEventId: "evt_c1",
      };
      await service.recordTransferReversals(input);
      // The payout that took the credit leaves `scheduled`; the seller gets a new open payout.
      await db.update(payout).set({ status: "paid" }).where(eq(payout.id, open));
      const next = await newPayout(seller, "scheduled", "0.00");

      await service.recordTransferReversals({ ...input, stripeEventId: "evt_c1_late" });

      expect(await figures(next)).toMatchObject({ net: "0.00", credits: [] });
      const lines = await db
        .select()
        .from(payoutLine)
        .where(and(eq(payoutLine.kind, "recovery"), eq(payoutLine.sourceEventId, `trr_${run}_c1`)));
      expect(lines).toHaveLength(1);
    });

    it("converges when the later reversal is reported first", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "500.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);
      const base = { stripeTransferId: t.stripeTransferId, transferAmountMinor: 500_000 };

      await service.recordTransferReversals({
        ...base,
        reversals: [reversal(`trr_${run}_d2`, 20_000)],
        stripeEventId: "evt_d2",
      });
      await service.recordTransferReversals({
        ...base,
        reversals: [reversal(`trr_${run}_d1`, 30_000), reversal(`trr_${run}_d2`, 20_000)],
        stripeEventId: "evt_d1",
      });

      expect(await reversedMinor(t.disbursementId)).toBe(50_000);
      expect((await figures(open)).net).toBe("0.00");
    });

    it("refuses reversals that come to more than the transfer, recording none of them", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "100.00");
      const paid = await newPayout(seller, "paid", "10.00");
      const t = await transfer(paid, 1_000);

      await expect(
        service.recordTransferReversals({
          stripeTransferId: t.stripeTransferId,
          transferAmountMinor: 1_000,
          reversals: [reversal(`trr_${run}_e1`, 600), reversal(`trr_${run}_e2`, 600)],
          stripeEventId: "evt_e",
        }),
      ).rejects.toThrow(/over_reversed/);
      expect(await reversedMinor(t.disbursementId)).toBe(0);
    });
  });

  describe("the payout's status", () => {
    it("becomes reversed only when every transfer is reversed in full", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "30.00");
      const one = await transfer(paid, 1_000);
      const two = await transfer(paid, 2_000);

      const firstFull = await service.recordTransferReversals({
        stripeTransferId: one.stripeTransferId,
        transferAmountMinor: 1_000,
        reversals: [reversal(`trr_${run}_f1`, 1_000)],
        stripeEventId: "evt_f1",
      });
      expect(firstFull).toMatchObject({ becameReversed: false });
      expect(await figures(paid)).toMatchObject({ status: "paid" });

      const secondFull = await service.recordTransferReversals({
        stripeTransferId: two.stripeTransferId,
        transferAmountMinor: 2_000,
        reversals: [reversal(`trr_${run}_f2`, 2_000)],
        stripeEventId: "evt_f2",
      });
      expect(secondFull).toMatchObject({ becameReversed: true });
      expect(await figures(paid)).toMatchObject({ status: "reversed" });
    });

    it("records the one transfer of a payout paid before transfers were recorded one by one", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "100.00");
      const transferId = `tr_legacy_${run}`;
      const paid = await newPayout(seller, "paid", "100.00", { stripeTransferId: transferId });

      const result = await service.recordTransferReversals({
        stripeTransferId: transferId,
        payoutId: paid,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_g1`, 4_000)],
        stripeEventId: "evt_g1",
      });

      expect(result).toMatchObject({ state: "recorded", becameReversed: false });
      const [row] = await db
        .select()
        .from(payoutDisbursement)
        .where(eq(payoutDisbursement.stripeTransferId, transferId));
      expect(row).toMatchObject({ legacy: true, amountMinor: 10_000, reversedAmountMinor: 4_000 });
    });

    it("ignores a transfer that is not the platform's", async () => {
      const result = await service.recordTransferReversals({
        stripeTransferId: `tr_unknown_${run}`,
        transferAmountMinor: 100,
        reversals: [reversal(`trr_${run}_h1`, 100)],
        stripeEventId: "evt_h1",
      });
      expect(result).toEqual({ state: "unknown_transfer" });
    });
  });

  describe("where the credit goes", () => {
    it("holds a reversal for finance, and opens no payout, when the seller has none open", async () => {
      const seller = await newSeller();
      const paid = await newPayout(seller, "paid", "100.00");
      const t = await transfer(paid, 10_000);

      await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_i1`, 1_000), reversal(`trr_${run}_i2`, 500)],
        stripeEventId: "evt_i",
      });

      const open = await db
        .select()
        .from(payout)
        .where(and(eq(payout.legalEntityId, seller), eq(payout.status, "scheduled")));
      expect(open).toHaveLength(0);
      expect(await reversedMinor(t.disbursementId)).toBe(1_500);
      const held = await heldFor(seller);
      expect(held.map((l) => l.amount).sort()).toEqual(["10.00", "5.00"]);
      expect(held.every((l) => l.heldCause === "recovery")).toBe(true);
      expect(held[0]?.heldReason).toBe("Stripe reversal not matched to money owed");
    });

    it("holds the credit for the next payout while the open one is being paid", async () => {
      const seller = await newSeller();
      const open = await newPayout(seller, "scheduled", "0.00", {
        failureReason: `${TRANSFER_OUTCOME_UNKNOWN_PREFIX}test`,
      });
      const paid = await newPayout(seller, "paid", "100.00");
      const t = await transfer(paid, 10_000);

      await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_j1`, 2_500)],
        stripeEventId: "evt_j1",
      });

      expect(await reversedMinor(t.disbursementId)).toBe(2_500);
      expect((await figures(open)).credits).toEqual([]);
      const held = await db
        .select()
        .from(payoutLine)
        .where(eq(payoutLine.heldLegalEntityId, seller));
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({ payoutId: null, heldCause: "recovery", amount: "25.00" });
    });
  });

  describe("recording what happened", () => {
    it("publishes the events of each new reversal and none for a repeat", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "100.00");
      const paid = await newPayout(seller, "paid", "100.00");
      const t = await transfer(paid, 10_000);
      const before = published.length;
      const input = {
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_k1`, 4_000)],
        stripeEventId: "evt_k",
      };

      await service.recordTransferReversals(input);
      await service.recordTransferReversals(input);

      const events = published.slice(before);
      expect(events.map((e) => e.eventType)).toEqual([
        "payout.recovery_recorded",
        "payout.disbursement_reversed",
      ]);
      expect(events[1]?.payload).toMatchObject({
        stripeReversalId: `trr_${run}_k1`,
        amountMinor: 4_000,
        reversedMinor: 4_000,
        remainingMinor: 6_000,
        payoutStatus: "paid",
      });
    });
  });

  describe("money received from a seller", () => {
    const received = (
      seller: string,
      over: Partial<Parameters<typeof service.recordMoneyReceived>[0]> = {},
    ) => ({
      legalEntityId: seller,
      amountMinor: 30_000,
      receivedOn: "2026-12-01",
      today: "2026-12-06",
      method: "bank_transfer" as const,
      methodOther: null,
      reference: `FPS ${run} ${randomUUID().slice(0, 6)}`,
      note: null,
      actorUserId: userId,
      ...over,
    });

    it("clears what the seller owes on their open payout", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const before = published.length;

      const result = await service.recordMoneyReceived(received(seller));

      expect(result.ok).toBe(true);
      expect(await figures(open)).toMatchObject({ net: "0.00", credits: ["300.00"] });
      const [recovery] = await db
        .select()
        .from(payoutRecovery)
        .where(eq(payoutRecovery.legalEntityId, seller));
      expect(recovery).toMatchObject({
        amountMinor: 30_000,
        payoutId: open,
        recordedByUserId: userId,
      });
      const credit = await db
        .select()
        .from(payoutLine)
        .where(eq(payoutLine.sourceEventId, `recovery:${recovery?.id}`));
      expect(credit).toHaveLength(1);
      expect(credit[0]).toMatchObject({ kind: "recovery", amount: "300.00", payoutId: open });
      expect(published.slice(before).map((e) => e.eventType)).toEqual(["payout.recovery_recorded"]);
    });

    it("clears part of what is owed and leaves the rest owed", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");

      await service.recordMoneyReceived(received(seller, { amountMinor: 10_000 }));

      expect((await figures(open)).net).toBe("-200.00");
    });

    it("refuses the same reference twice for a seller, whatever its case", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const reference = `REF-${run}-dup`;

      await service.recordMoneyReceived(received(seller, { amountMinor: 10_000, reference }));
      const again = await service.recordMoneyReceived(
        received(seller, { amountMinor: 10_000, reference: reference.toLowerCase() }),
      );

      expect(again).toMatchObject({ ok: false, refusal: { code: "already_recorded" } });
      expect((await figures(open)).net).toBe("-200.00");
    });

    it("refuses more than is owed, and when nothing is owed", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const tooMuch = await service.recordMoneyReceived(received(seller, { amountMinor: 30_001 }));
      expect(tooMuch).toMatchObject({ ok: false, refusal: { code: "more_than_owed" } });

      const none = await newSeller();
      const nothing = await service.recordMoneyReceived(received(none));
      expect(nothing).toMatchObject({ ok: false, refusal: { code: "nothing_owed" } });
    });

    it("refuses while the seller's payout is being paid", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      await db
        .update(payout)
        .set({ failureReason: `${TRANSFER_OUTCOME_UNKNOWN_PREFIX}test` })
        .where(eq(payout.id, open));

      const result = await service.recordMoneyReceived(received(seller));

      expect(result).toMatchObject({ ok: false, refusal: { code: "payout_being_paid" } });
    });

    it("refuses details that do not say when, how and under what reference", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const result = await service.recordMoneyReceived(
        received(seller, { receivedOn: "2026-12-09" }),
      );
      expect(result).toMatchObject({ ok: false, refusal: { code: "date_in_future" } });
    });
  });

  describe("reversing part of a transfer for staff", () => {
    it("asks Stripe once, records the reversal, and a later webhook adds nothing", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);
      const asked: { idempotencyKey: string; amountMinor: number }[] = [];
      const gateway = {
        createReversal: async (input: { idempotencyKey: string; amountMinor: number }) => {
          asked.push(input);
          return { id: `trr_${run}_staff`, amountMinor: input.amountMinor };
        },
      };

      const result = await service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 30_000,
        actorUserId: userId,
      });

      expect(result.ok).toBe(true);
      expect(asked).toHaveLength(1);
      expect(asked[0]?.idempotencyKey).toBe(`payout:${paid}:reversal:${t.disbursementId}:0:30000`);
      expect(await figures(open)).toMatchObject({ net: "0.00", credits: ["300.00"] });

      const webhook = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 500_000,
        reversals: [reversal(`trr_${run}_staff`, 30_000)],
        stripeEventId: "evt_staff",
      });
      expect(webhook).toMatchObject({ state: "recorded", recorded: [] });
      expect(await reversedMinor(t.disbursementId)).toBe(30_000);
    });

    it("refuses more than is owed or more than the transfer has left, without asking Stripe", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5.00");
      const t = await transfer(paid, 500);
      let asked = 0;
      const gateway = {
        createReversal: async () => {
          asked += 1;
          return { id: "trr_never", amountMinor: 1 };
        },
      };

      const overOwed = await service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 30_001,
        actorUserId: userId,
      });
      const overTransfer = await service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 501,
        actorUserId: userId,
      });

      expect(overOwed).toMatchObject({ ok: false, refusal: { code: "more_than_owed" } });
      expect(overTransfer).toMatchObject({
        ok: false,
        refusal: { code: "more_than_transfer_left" },
      });
      expect(asked).toBe(0);
    });
  });

  describe("a payout still in clawback_pending", () => {
    it("is not a debt on the open payout, so money received for it is refused as nothing owed", async () => {
      const seller = await newSeller();
      // The single-transfer path moved a negative payout out of `scheduled` before this change.
      const stuck = await newPayout(seller, "scheduled", "-300.00");
      await db.update(payout).set({ status: "clawback_pending" }).where(eq(payout.id, stuck));

      const result = await service.recordMoneyReceived({
        legalEntityId: seller,
        amountMinor: 30_000,
        receivedOn: "2026-12-01",
        today: "2026-12-06",
        method: "bank_transfer",
        methodOther: null,
        reference: `FPS ${run} stuck`,
        note: null,
        actorUserId: userId,
      });

      expect(result).toMatchObject({ ok: false, refusal: { code: "nothing_owed" } });
    });
  });

  describe("a reversal beyond what the seller owes", () => {
    it("credits only what is owed, holds the rest for finance, and never lets it join a payout", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "100.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      const result = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 500_000,
        reversals: [reversal(`trr_${run}_cap`, 30_000)],
        stripeEventId: "evt_cap",
      });

      expect(result).toMatchObject({
        state: "recorded",
        unmatched: [{ reversalId: `trr_${run}_cap`, amountMinor: 20_000 }],
      });
      expect(await figures(open)).toMatchObject({ net: "0.00", credits: ["100.00"] });
      const held = await heldFor(seller);
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({ payoutId: null, amount: "200.00", kind: "recovery" });

      // Nothing the system does by itself takes it: not a payout opening, not a held line returning.
      const taken = await db.transaction(async (tx) => {
        const r = new DrizzlePayoutRepository(tx as never);
        const back = await r.takeBackHeldLines(seller, open);
        const joined = await r.joinHeldLinesToPayout(seller, open);
        return { back, joined, sellers: await r.listLegalEntityIdsWithHeldLines() };
      });
      expect(taken.back).toEqual([]);
      expect(taken.joined).toBe(0);
      expect(taken.sellers).not.toContain(seller);
      expect(await heldFor(seller)).toHaveLength(1);
    });

    it("creates no netting credit for a debt that sits on a payout in clawback_pending", async () => {
      const seller = await newSeller();
      const stuck = await newPayout(seller, "scheduled", "-300.00");
      await db.update(payout).set({ status: "clawback_pending" }).where(eq(payout.id, stuck));
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      const result = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 500_000,
        reversals: [reversal(`trr_${run}_stuck`, 30_000)],
        stripeEventId: "evt_stuck",
      });

      expect(result).toMatchObject({ state: "recorded", unmatched: [{ amountMinor: 30_000 }] });
      const credits = await db
        .select()
        .from(payoutLine)
        .where(and(eq(payoutLine.kind, "recovery"), eq(payoutLine.payoutId, stuck)));
      expect(credits).toHaveLength(0);
      expect((await heldFor(seller)).map((l) => l.amount)).toEqual(["300.00"]);
      expect((await figures(stuck)).net).toBe("-300.00");
    });
  });

  describe("a transfer backfilled with reversals already counted", () => {
    async function backfilled(seller: string, amountMinor: number, reversed: number) {
      const paid = await newPayout(seller, "paid", "500.00");
      const [row] = await db
        .insert(payoutDisbursement)
        .values({
          payoutId: paid,
          method: "stripe",
          status: "created",
          amountMinor,
          stripeTransferId: `tr_${randomUUID()}`,
          legacy: true,
          reversedAmountMinor: reversed,
        })
        .returning();
      return { paid, disbursementId: row?.id ?? "", stripeTransferId: row?.stripeTransferId ?? "" };
    }

    it("counts the old reversal once: a total of 500 and a credit of the new one alone", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const t = await backfilled(seller, 100_000, 30_000);

      const result = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 100_000,
        reversals: [
          reversal(`trr_${run}_new`, 20_000, { created: 2_000 }),
          reversal(`trr_${run}_old`, 30_000, { created: 1_000 }),
        ],
        stripeEventId: "evt_backfill",
      });

      expect(result).toMatchObject({ state: "recorded", recorded: [{ id: `trr_${run}_new` }] });
      expect(await reversedMinor(t.disbursementId)).toBe(50_000);
      expect(await figures(open)).toMatchObject({ net: "-100.00", credits: ["200.00"] });
      const rows = await db
        .select()
        .from(payoutDisbursementReversal)
        .where(eq(payoutDisbursementReversal.disbursementId, t.disbursementId));
      expect(rows.map((r) => [r.stripeReversalId, r.legacy]).sort()).toEqual([
        [`trr_${run}_new`, false],
        [`trr_${run}_old`, true],
      ]);
      // Listed again, nothing more is counted.
      await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 100_000,
        reversals: [
          reversal(`trr_${run}_new`, 20_000, { created: 2_000 }),
          reversal(`trr_${run}_old`, 30_000, { created: 1_000 }),
        ],
        stripeEventId: "evt_backfill_again",
      });
      expect(await reversedMinor(t.disbursementId)).toBe(50_000);
    });

    it("does not call a full reversal an over-reversal, and reverses the payout", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const t = await backfilled(seller, 50_000, 30_000);

      const result = await service.recordTransferReversals({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 50_000,
        reversals: [
          reversal(`trr_${run}_fold`, 30_000, { created: 1_000 }),
          reversal(`trr_${run}_fnew`, 20_000, { created: 2_000 }),
        ],
        stripeEventId: "evt_full_backfill",
      });

      expect(result).toMatchObject({ state: "recorded", becameReversed: true });
      expect(await reversedMinor(t.disbursementId)).toBe(50_000);
      expect(await figures(t.paid)).toMatchObject({ status: "reversed" });
    });
  });

  describe("recovering a debt once", () => {
    const received = (seller: string, amountMinor: number) => ({
      legalEntityId: seller,
      amountMinor,
      receivedOn: "2026-12-01",
      today: "2026-12-06",
      method: "bank_transfer" as const,
      methodOther: null,
      reference: `FPS ${run} ${randomUUID().slice(0, 6)}`,
      note: null,
      actorUserId: userId,
    });

    it("reserves a staff reversal before Stripe is asked, so money received cannot clear the same debt", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let asked: () => void = () => {};
      const stripeAsked = new Promise<void>((resolve) => {
        asked = resolve;
      });
      const gateway = {
        createReversal: async (input: { amountMinor: number }) => {
          asked();
          await held;
          return { id: `trr_${run}_race`, amountMinor: input.amountMinor, created: 3_000 };
        },
      };
      const reversing = service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 30_000,
        actorUserId: userId,
      });
      await stripeAsked;

      // While Stripe is being asked, the same £300 cannot be recorded as received.
      const meanwhile = await service.recordMoneyReceived(received(seller, 30_000));
      expect(meanwhile).toMatchObject({ ok: false, refusal: { code: "nothing_owed" } });

      release();
      expect(await reversing).toMatchObject({ ok: true });
      expect(await figures(open)).toMatchObject({ net: "0.00", credits: ["300.00"] });
      const [request] = await db
        .select()
        .from(payoutReversalRequest)
        .where(eq(payoutReversalRequest.disbursementId, t.disbursementId));
      expect(request).toMatchObject({ status: "settled", stripeReversalId: `trr_${run}_race` });
    });

    it("lets money received clear the debt once the reservation is freed by a refusal from Stripe", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);
      const gateway = {
        createReversal: async () => {
          throw new Error("insufficient_funds");
        },
      };

      await expect(
        service.requestTransferReversal(gateway as never, {
          stripeTransferId: t.stripeTransferId,
          amountMinor: 30_000,
          actorUserId: userId,
        }),
      ).rejects.toThrow("insufficient_funds");

      expect((await service.recordMoneyReceived(received(seller, 30_000))).ok).toBe(true);
      expect((await figures(open)).net).toBe("0.00");
      // Asking again after a refusal is a new request, not the cancelled one.
      const [cancelled] = await db
        .select()
        .from(payoutReversalRequest)
        .where(eq(payoutReversalRequest.disbursementId, t.disbursementId));
      expect(cancelled?.status).toBe("cancelled");
    });

    it("keeps who asked when the webhook records the reversal first, and says when a staff reversal reverses the payout", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "3.00");
      const t = await transfer(paid, 30_000);
      const gateway = {
        // The webhook arrives while the request is still being answered.
        createReversal: async (input: { metadata: Record<string, string> }) => {
          await service.recordTransferReversals({
            stripeTransferId: t.stripeTransferId,
            transferAmountMinor: 30_000,
            reversals: [
              reversal(`trr_${run}_first`, 30_000, {
                created: 4_000,
                requestId: input.metadata.requestId ?? "",
              }),
            ],
            stripeEventId: "evt_first",
          });
          return { id: `trr_${run}_first`, amountMinor: 30_000, created: 4_000 };
        },
      };

      const result = await service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 30_000,
        actorUserId: userId,
      });

      // The webhook reversed the payout and told the seller; the request path adds nothing.
      expect(result).toMatchObject({ ok: true, becameReversed: false });
      const [row] = await db
        .select()
        .from(payoutDisbursementReversal)
        .where(eq(payoutDisbursementReversal.stripeReversalId, `trr_${run}_first`));
      expect(row?.requestedByUserId).toBe(userId);
      expect(await figures(paid)).toMatchObject({ status: "reversed" });
    });

    it("reports a staff reversal that takes back the whole payout, once", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "3.00");
      const t = await transfer(paid, 30_000);
      const gateway = {
        createReversal: async (input: { amountMinor: number }) => ({
          id: `trr_${run}_whole`,
          amountMinor: input.amountMinor,
          created: 5_000,
        }),
      };

      const result = await service.requestTransferReversal(gateway as never, {
        stripeTransferId: t.stripeTransferId,
        amountMinor: 30_000,
        actorUserId: userId,
      });

      expect(result).toMatchObject({ ok: true, becameReversed: true });
    });
  });

  describe("what is never dropped silently", () => {
    const alerts = { notRecorded: vi.fn(async () => {}), unmatched: vi.fn(async () => {}) };
    const problemNotifier = { payoutProblem: vi.fn(async () => {}) };
    const wrapperDeps = {
      transactionRunner: apiRunner,
      domainEventSink: undefined,
      payoutRepoForTx: (tx: unknown) => new DrizzlePayoutRepository(tx as never),
      reversalAlerts: alerts,
      problemNotifier,
    } as unknown as PayoutServiceDeps;
    const record = (input: Parameters<typeof recordTransferReversals>[1]) =>
      recordTransferReversals(wrapperDeps, input);

    it("raises a finance alert for a reversal of a payout transfer that is not recorded here", async () => {
      alerts.notRecorded.mockClear();
      const result = await record({
        stripeTransferId: `tr_missing_${run}`,
        payoutId: randomUUID(),
        transferAmountMinor: 5_000,
        reversals: [reversal(`trr_${run}_m1`, 2_000)],
        stripeEventId: "evt_m1",
      });

      expect(result).toEqual({ known: false, recorded: 0 });
      expect(alerts.notRecorded).toHaveBeenCalledWith(
        expect.objectContaining({
          stripeTransferId: `tr_missing_${run}`,
          amountMinor: 2_000,
          cause: "unknown_transfer",
        }),
      );
    });

    it("stays quiet about a transfer that names no payout, which is not a payout transfer", async () => {
      alerts.notRecorded.mockClear();
      await record({
        stripeTransferId: `tr_other_${run}`,
        transferAmountMinor: 5_000,
        reversals: [reversal(`trr_${run}_m2`, 2_000)],
        stripeEventId: "evt_m2",
      });
      expect(alerts.notRecorded).not.toHaveBeenCalled();
    });

    it("raises a finance alert, and still fails so Stripe sends it again, for reversals that do not add up", async () => {
      alerts.notRecorded.mockClear();
      const seller = await newSeller();
      await openPayoutOwing(seller, "100.00");
      const paid = await newPayout(seller, "paid", "10.00");
      const t = await transfer(paid, 1_000);

      await expect(
        record({
          stripeTransferId: t.stripeTransferId,
          transferAmountMinor: 1_000,
          reversals: [reversal(`trr_${run}_m3`, 600), reversal(`trr_${run}_m4`, 600)],
          stripeEventId: "evt_m3",
        }),
      ).rejects.toThrow(/over_reversed/);

      expect(alerts.notRecorded).toHaveBeenCalledWith(
        expect.objectContaining({ stripeTransferId: t.stripeTransferId, cause: "over_reversed" }),
      );
    });

    it("raises a finance alert for a reversal held because nothing is owed, and tells the seller nothing", async () => {
      alerts.unmatched.mockClear();
      problemNotifier.payoutProblem.mockClear();
      const seller = await newSeller();
      const paid = await newPayout(seller, "paid", "100.00");
      const t = await transfer(paid, 10_000);

      await record({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_m5`, 4_000)],
        stripeEventId: "evt_m5",
      });

      expect(alerts.unmatched).toHaveBeenCalledWith({
        stripeTransferId: t.stripeTransferId,
        reversalId: `trr_${run}_m5`,
        amountMinor: 4_000,
      });
      expect(problemNotifier.payoutProblem).not.toHaveBeenCalled();
    });

    it("tells the seller only when every transfer is reversed in full", async () => {
      problemNotifier.payoutProblem.mockClear();
      const seller = await newSeller();
      const paid = await newPayout(seller, "paid", "100.00");
      const t = await transfer(paid, 10_000);

      await record({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_m6`, 4_000)],
        stripeEventId: "evt_m6",
      });
      expect(problemNotifier.payoutProblem).not.toHaveBeenCalled();

      await record({
        stripeTransferId: t.stripeTransferId,
        transferAmountMinor: 10_000,
        reversals: [reversal(`trr_${run}_m6`, 4_000), reversal(`trr_${run}_m7`, 6_000)],
        stripeEventId: "evt_m7",
      });
      expect(problemNotifier.payoutProblem).toHaveBeenCalledTimes(1);
    });
  });

  describe("lock order", () => {
    it("waits for the seller's slot before it locks any payout row", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      let release: () => void = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let holding: () => void = () => {};
      const isHolding = new Promise<void>((resolve) => {
        holding = resolve;
      });
      // A path that holds the slot (as a payout run or a refund does) and works on the payouts.
      const holder = db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`payout_open:${seller}`}))`);
        holding();
        await released;
      });
      await isHolding;

      let done = false;
      const recording = service
        .recordTransferReversals({
          stripeTransferId: t.stripeTransferId,
          transferAmountMinor: 500_000,
          reversals: [reversal(`trr_${run}_lock`, 30_000)],
          stripeEventId: "evt_lock",
        })
        .then((r) => {
          done = true;
          return r;
        });
      await new Promise((resolve) => setTimeout(resolve, 400));

      // It is waiting at the slot, and holds neither payout row: another transaction can take both.
      expect(done).toBe(false);
      await db.transaction(async (tx) => {
        const rows = await tx.execute(
          sql`select id from payout where id in (${open}, ${paid}) for update nowait`,
        );
        expect((rows as unknown as { rows: unknown[] }).rows).toHaveLength(2);
      });

      release();
      await holder;
      expect(await recording).toMatchObject({ state: "recorded" });
      expect(await reversedMinor(t.disbursementId)).toBe(30_000);
    });

    it("takes the slot before any payout row on the path that records a legacy transfer", async () => {
      const seller = await newSeller();
      const open = await openPayoutOwing(seller, "300.00");
      const transferId = `tr_legacy_lock_${run}`;
      const paid = await newPayout(seller, "paid", "5000.00", { stripeTransferId: transferId });

      let release: () => void = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let holding: () => void = () => {};
      const isHolding = new Promise<void>((resolve) => {
        holding = resolve;
      });
      const holder = db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`payout_open:${seller}`}))`);
        holding();
        await released;
      });
      await isHolding;

      let done = false;
      const recording = service
        .recordTransferReversals({
          stripeTransferId: transferId,
          payoutId: paid,
          transferAmountMinor: 500_000,
          reversals: [reversal(`trr_${run}_legacy_lock`, 30_000)],
          stripeEventId: "evt_legacy_lock",
        })
        .then((r) => {
          done = true;
          return r;
        });
      await new Promise((resolve) => setTimeout(resolve, 400));

      // Waiting at the slot, with nothing written and no payout row held: not even the key-share
      // lock a new money movement's foreign key would take on the paid payout.
      expect(done).toBe(false);
      await db.transaction(async (tx) => {
        const rows = await tx.execute(
          sql`select id from payout where id in (${open}, ${paid}) for update nowait`,
        );
        expect((rows as unknown as { rows: unknown[] }).rows).toHaveLength(2);
      });
      const early = await db
        .select()
        .from(payoutDisbursement)
        .where(eq(payoutDisbursement.stripeTransferId, transferId));
      expect(early).toHaveLength(0);

      release();
      await holder;
      expect(await recording).toMatchObject({ state: "recorded" });
      const [after] = await db
        .select()
        .from(payoutDisbursement)
        .where(eq(payoutDisbursement.stripeTransferId, transferId));
      expect(after).toMatchObject({ legacy: true, reversedAmountMinor: 30_000 });
    });

    it("does not deadlock with a path that holds the slot and then locks the payouts", async () => {
      const seller = await newSeller();
      await openPayoutOwing(seller, "300.00");
      const paid = await newPayout(seller, "paid", "5000.00");
      const t = await transfer(paid, 500_000);

      // Many reversals and many slot-then-payout transactions at once: each takes the slot first,
      // so none waits for a row another holds while waiting for the slot.
      const results = await Promise.all([
        ...Array.from({ length: 6 }, (_, i) =>
          service.recordTransferReversals({
            stripeTransferId: t.stripeTransferId,
            transferAmountMinor: 500_000,
            reversals: [reversal(`trr_${run}_dl${i}`, 1_000)],
            stripeEventId: `evt_dl${i}`,
          }),
        ),
        ...Array.from({ length: 6 }, () =>
          runner.runInTransaction(async (tx) => {
            const r = new DrizzlePayoutRepository(tx);
            await r.lockOpenPayoutSlot(seller);
            await r.findOpenPayoutPosition(seller);
            await r.findByIdForUpdate(paid);
            return null;
          }),
        ),
      ]);

      expect(results).toHaveLength(12);
      expect(await reversedMinor(t.disbursementId)).toBe(6_000);
    });
  });
});
