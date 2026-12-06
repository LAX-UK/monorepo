import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  consignmentAgreement,
  domainEvent,
  itemSubmission,
  legalEntity,
  lot,
  payment,
  payout,
  payoutLine,
  saleSellerTerms,
} from "@auction/db/schema";
import type { PayoutClearingSettings } from "@auction/domain";
import {
  ConnectTransferInitiationService,
  PayoutAdjustmentService,
  type PayoutSettlementDeps,
  createSettlement,
  moveHeldLineBack,
  moveLineToNextPayout,
  payoutRepoForTx,
  settlementSellerTermsForTx,
} from "@auction/finance-runtime";
import {
  DrizzlePayoutClearingSettingsReader,
  DrizzlePayoutRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { recordCaptured } from "../../testing/payment-captured-fixture.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { apiDomainEventSinkPort } from "./finance-payout-bridge.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const SETTINGS: PayoutClearingSettings = {
  holdDays: { stripe: 7, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
  settlementPeriodBusinessDays: 10,
  settlementStart: "cleared_date",
};
const UNSET: PayoutClearingSettings = {
  holdDays: { stripe: null, recorded_bank_transfer: null, private_sale_bank_reference: null },
  settlementPeriodBusinessDays: 10,
  settlementStart: null,
};

/**
 * A seller's open payout against a real database: what joins and when, one payout however many runs
 * and refund lines race to open it, and a payout that is being paid taking nothing more. The
 * settings are given to the run (never written to the shared settings rows).
 */
describe.skipIf(!HAS_DB)("preparing a seller's open payout (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePayoutRepository(db);
  const runner = new DrizzleTransactionRunner(db);
  const adjustments = new PayoutAdjustmentService(runner, repo);
  let settings: PayoutClearingSettings = SETTINGS;
  const published: string[] = [];
  const deps: PayoutSettlementDeps = {
    repo,
    transactionRunner: runner,
    domainEventSink: {
      withTx: () => ({
        publish: async (event) => {
          published.push(event.eventType);
        },
      }),
    },
    payoutAdjustments: undefined,
    payoutRepoForTx: (tx) => payoutRepoForTx(repo, tx),
    sellerTermsForTx: settlementSellerTermsForTx,
    clearingSettingsForTx: () => ({ read: async () => settings }),
  };

  const run = randomUUID().slice(0, 8);
  const userId = `prepare-${run}`;
  const buyerEntity = randomUUID();
  const entityIds = [buyerEntity];
  const lotIds: string[] = [];
  const submissionIds: string[] = [];

  async function newSeller(): Promise<string> {
    const id = randomUUID();
    entityIds.push(id);
    await db.insert(legalEntity).values({
      id,
      displayName: `Prepare ${id.slice(0, 4)}`,
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: userId,
      status: "approved",
    });
    return id;
  }

  type SaleSeed = {
    seller: string;
    /** When the buyer's payment is dated (its row's date, as a payment captured then). */
    paidAt: string;
    hammer?: number;
    /** Paid by a bank transfer staff recorded as received on this day, with no Stripe charge. */
    receivedOn?: string;
  };
  async function sale(seed: SaleSeed): Promise<string> {
    const hammer = seed.hammer ?? 1_000;
    const lotId = randomUUID();
    lotIds.push(lotId);
    await db.insert(lot).values({
      id: lotId,
      title: `Prepare ${lotId.slice(0, 6)}`,
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: hammer.toFixed(2),
      minBidIncrement: "10.00",
      startTime: new Date(Date.now() - 10 * 86_400_000),
      endTime: new Date(Date.now() - 2 * 86_400_000),
      status: "ended",
      sellerLegalEntityId: seed.seller,
      winnerId: userId,
      buyerLegalEntityId: buyerEntity,
    });
    const submissionId = randomUUID();
    submissionIds.push(submissionId);
    await db.insert(itemSubmission).values({
      id: submissionId,
      legalEntityId: seed.seller,
      title: "Consigned work",
      convertedLotId: lotId,
    });
    const [agreement] = await db
      .insert(consignmentAgreement)
      .values({
        submissionId,
        legalEntityId: seed.seller,
        termsVersion: "v1",
        commissionPercent: "10.00",
        acceptedAt: new Date("2026-10-01T10:00:00Z"),
      })
      .returning({ id: consignmentAgreement.id });
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId: userId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: seed.seller,
        amount: hammer.toFixed(2),
        platformFee: "0.00",
        status: "captured",
        ...(seed.receivedOn ? {} : { stripeChargeId: `ch_${lotId}` }),
        createdAt: new Date(seed.paidAt),
      })
      .returning({ id: payment.id });
    if (!paid || !agreement) throw new Error("sale was not stored");
    // Dated by its capture event: the moment its hold counts from (a recorded transfer by the day
    // it was received).
    if (!seed.receivedOn) await recordCaptured(db, paid.id, new Date(seed.paidAt));
    await db.insert(saleSellerTerms).values({
      paymentId: paid.id,
      lotId,
      sellerLegalEntityId: seed.seller,
      hammerPence: hammer * 100,
      premiumPence: 0,
      ruleVersion: "agreement_hammer_v1",
      basis: "agreement",
      agreementId: agreement.id,
      commissionBps: 1000,
      commissionPence: hammer * 10,
      commissionVatTreatment: "not_registered",
      commissionVatBps: 0,
      commissionVatPence: 0,
      sellerNetPence: hammer * 90,
    });
    if (seed.receivedOn) {
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: paid.id,
        eventType: "payment.bank_transfer_recorded",
        payload: { paymentId: paid.id, receivedOn: seed.receivedOn },
        producer: "integration-test",
        schemaVersion: 1,
      });
    }
    return paid.id;
  }

  const prepare = (seller: string, on: string) =>
    createSettlement(deps, null, { legalEntityId: seller, periodEnd: new Date(on) });
  const scheduled = async (seller: string) =>
    db
      .select()
      .from(payout)
      .where(and(eq(payout.legalEntityId, seller), eq(payout.status, "scheduled")));
  const linesOf = async (payoutId: string) =>
    db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.payoutId, payoutId))
      .orderBy(asc(payoutLine.createdAt));

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: userId, name: userId, email: `${userId}@integration.test` },
    ]);
    await db.insert(legalEntity).values({
      id: buyerEntity,
      displayName: "Prepare buyer",
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: userId,
      status: "approved",
    });
  });

  afterAll(async () => {
    const payouts = await db
      .select({ id: payout.id })
      .from(payout)
      .where(inArray(payout.legalEntityId, entityIds));
    const ids = payouts.map((p) => p.id);
    if (ids.length) {
      await db.delete(payoutLine).where(inArray(payoutLine.payoutId, ids));
    }
    await db.delete(payoutLine).where(inArray(payoutLine.heldLegalEntityId, entityIds));
    await db.delete(payout).where(inArray(payout.legalEntityId, entityIds));
    const paymentIds = (
      await db.select({ id: payment.id }).from(payment).where(inArray(payment.lotId, lotIds))
    ).map((p) => p.id);
    if (paymentIds.length) {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, paymentIds));
      await db.delete(saleSellerTerms).where(inArray(saleSellerTerms.paymentId, paymentIds));
    }
    await db.delete(payment).where(inArray(payment.lotId, lotIds));
    await db
      .delete(consignmentAgreement)
      .where(inArray(consignmentAgreement.submissionId, submissionIds));
    await db.delete(itemSubmission).where(inArray(itemSubmission.id, submissionIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
    await deleteIdentityUserFixtures(db, [userId]);
  });

  it("reads the clearing settings as stored: an unset hold is unset, never a default", async () => {
    class Rollback extends Error {}
    // Read inside a transaction that is rolled back, so the shared settings rows are never changed.
    await expect(
      db.transaction(async (tx) => {
        const reader = new DrizzlePayoutClearingSettingsReader(tx as unknown as Database);
        await tx.execute(sql`delete from bid_finance_setting
          where key in ('payout_hold_days_stripe', 'payout_settlement_start')`);
        const before = await reader.read();
        // Holds and the start have no row until they are set; the period has its default.
        expect(before.holdDays.stripe).toBeNull();
        expect(before.settlementStart).toBeNull();
        expect(before.settlementPeriodBusinessDays).toBe(10);
        await tx.execute(sql`
          insert into bid_finance_setting (key, value) values
            ('payout_hold_days_stripe', '9'), ('payout_settlement_start', 'cleared_date')`);
        const after = await reader.read();
        expect(after.holdDays.stripe).toBe(9);
        expect(after.settlementStart).toBe("cleared_date");
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it("prepares nothing, opens nothing and reads nothing while a hold or the start is unset", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-06-01T10:00:00Z" });
    settings = UNSET;
    try {
      const result = await prepare(seller, "2026-12-01T10:00:00Z");
      expect(result).toMatchObject({ ok: false, reason: "not_preparable" });
      expect(await scheduled(seller)).toEqual([]);
      // No snapshot was stored for the waiting sale either.
      expect(
        (
          await db
            .select()
            .from(saleSellerTerms)
            .where(eq(saleSellerTerms.sellerLegalEntityId, seller))
        ).length,
      ).toBe(1);
    } finally {
      settings = SETTINGS;
    }
  });

  it("adds a card sale once its hold has ended, on the day itself, with the dates it stores", async () => {
    const seller = await newSeller();
    const paymentId = await sale({ seller, paidAt: "2026-12-01T10:00:00Z" });
    // Paid Tuesday 1 December, held 7 days: it clears on Tuesday 8 December.
    const early = await prepare(seller, "2026-12-07T10:00:00Z");
    expect(early).toMatchObject({ ok: false, reason: "no_pending_payments" });
    expect(await scheduled(seller)).toEqual([]);

    const on = await prepare(seller, "2026-12-08T09:00:00Z");
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    expect(on.created).toBe(true);
    const [only] = await linesOf(on.payout.id);
    expect(only).toMatchObject({
      paymentId,
      kind: "sale",
      paidOn: "2026-12-01",
      clearedOn: "2026-12-08",
      // Ten working days from the day the hold ended.
      payBy: "2026-12-22",
    });
    expect(on.payout).toMatchObject({ grossAmount: "1000.00", netAmount: "900.00" });
  });

  it("joins a recorded bank transfer on the day it was received, and not a captured payment with no money behind it", async () => {
    const seller = await newSeller();
    const recorded = await sale({
      seller,
      paidAt: "2026-12-05T15:00:00Z",
      receivedOn: "2026-12-03",
    });
    // Marked captured by hand with no charge and no recorded transfer: never paid out.
    const bare = await sale({ seller, paidAt: "2026-12-05T15:00:00Z", receivedOn: "2026-12-03" });
    await db.delete(domainEvent).where(eq(domainEvent.aggregateId, bare));
    const result = await prepare(seller, "2026-12-06T09:00:00Z");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const lines = await linesOf(result.payout.id);
    expect(lines.map((l) => l.paymentId)).toEqual([recorded]);
    // Dated from the day it was received, not the day it was recorded.
    expect(lines[0]).toMatchObject({ paidOn: "2026-12-03", clearedOn: "2026-12-03" });
  });

  it("adds to the open payout instead of making another, and its figures are all of its lines", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z", hammer: 1_000 });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 500 });
    const second = await prepare(seller, "2026-12-02T10:00:00Z");
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.created).toBe(false);
    expect(second.payout.id).toBe(first.payout.id);
    expect(second.payout.lines).toHaveLength(1);
    expect(second.payout).toMatchObject({
      grossAmount: "1500.00",
      netAmount: "1350.00",
      sellerTermsTotals: { hammer: "1500.00", commission: "150.00", commissionVat: "0.00" },
    });
    expect(await scheduled(seller)).toHaveLength(1);
    // It ends later than it started: the period moved with the lines.
    const [row] = await scheduled(seller);
    expect(row?.periodEnd.toISOString()).toBe("2026-12-02T10:00:00.000Z");
    expect(published.filter((e) => e === "payout.prepared").length).toBeGreaterThanOrEqual(2);
  });

  it("holds a sale back for an open dispute, and keeps the others joining", async () => {
    const seller = await newSeller();
    const disputed = await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const fine = await sale({ seller, paidAt: "2026-11-01T11:00:00Z" });
    const caseId = randomUUID();
    await db.execute(sql`
      insert into dispute_case (id, stripe_dispute_id, stripe_charge_id, currency, status,
                                allocation_state, amount_pence, stripe_created_at, last_event_at)
      values (${caseId}, ${`dp_${caseId}`}, ${`ch_${caseId}`}, 'gbp', 'needs_response', 'allocated',
              1000, now(), now())`);
    await db.execute(sql`
      insert into dispute_case_candidate (case_id, payment_id) values (${caseId}, ${disputed})`);
    try {
      const result = await prepare(seller, "2026-12-01T10:00:00Z");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.payout.lines.map((l) => l.paymentId)).toEqual([fine]);
      expect(result.waiting).toEqual([
        { paymentId: disputed, blockers: [{ code: "dispute_open" }] },
      ]);
    } finally {
      await db.execute(sql`delete from dispute_case_candidate where case_id = ${caseId}`);
      await db.execute(sql`delete from dispute_case where id = ${caseId}`);
    }
  });

  it("writes its events through the real publisher: a new payout is announced and every run is on its history", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const events = new DomainEventSink(
      new DomainEventPublisher({ publishValidateMode: "enforce" }),
      db,
    );
    const real: PayoutSettlementDeps = { ...deps, domainEventSink: apiDomainEventSinkPort(events) };
    const first = await createSettlement(real, null, {
      legalEntityId: seller,
      periodEnd: new Date("2026-12-01T10:00:00Z"),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await sale({ seller, paidAt: "2026-11-02T10:00:00Z" });
    const second = await createSettlement(real, null, {
      legalEntityId: seller,
      periodEnd: new Date("2026-12-02T10:00:00Z"),
    });
    expect(second.ok).toBe(true);
    const stored = await db
      .select({ type: domainEvent.eventType, payload: domainEvent.payload })
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, first.payout.id))
      .orderBy(asc(domainEvent.id));
    expect(stored.map((e) => e.type)).toEqual([
      "payout.settlement_created",
      "payout.prepared",
      "payout.prepared",
    ]);
    expect(stored.map((e) => (e.payload as { created?: boolean }).created)).toEqual([
      undefined,
      true,
      false,
    ]);
    await db.delete(domainEvent).where(eq(domainEvent.aggregateId, first.payout.id));
  });

  it("two runs at once make one payout with each sale once", async () => {
    for (let round = 0; round < 3; round += 1) {
      const seller = await newSeller();
      const sales = await Promise.all(
        [1, 2, 3].map((i) => sale({ seller, paidAt: `2026-11-0${i}T10:00:00Z` })),
      );
      const outcomes = await Promise.all([
        prepare(seller, "2026-12-01T10:00:00Z"),
        prepare(seller, "2026-12-01T10:00:01Z"),
        prepare(seller, "2026-12-01T10:00:02Z"),
      ]);
      expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
      const open = await scheduled(seller);
      expect(open).toHaveLength(1);
      const lines = await linesOf(open[0]?.id as string);
      expect(lines.map((l) => l.paymentId).sort()).toEqual([...sales].sort());
    }
  });

  it("a run and a dispute line racing to open a seller's payout make one payout", async () => {
    for (let round = 0; round < 4; round += 1) {
      const seller = await newSeller();
      const sold = await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
      const other = await sale({ seller, paidAt: "2026-12-05T10:00:00Z" });
      await Promise.all([
        prepare(seller, "2026-12-01T10:00:00Z"),
        adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
          legalEntityId: seller,
          paymentId: other,
          amount: "-10.00",
          kind: "dispute",
          sourceEventId: `evt_${randomUUID()}`,
          note: "Dispute fixture",
        }),
      ]);
      const open = await scheduled(seller);
      expect(open).toHaveLength(1);
      const lines = await linesOf(open[0]?.id as string);
      expect(lines.map((l) => l.kind).sort()).toEqual(["dispute", "sale"]);
      expect(lines.find((l) => l.kind === "sale")?.paymentId).toBe(sold);
      expect(open[0]).toMatchObject({ grossAmount: "990.00", netAmount: "890.00" });
    }
  });

  it("takes nothing more while the payout is being paid: a line is held for the next payout, and a run adds nothing", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    // A transfer was attempted and Stripe has not said whether it exists.
    await db
      .update(payout)
      .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
      .where(eq(payout.id, first.payout.id));
    await sale({ seller, paidAt: "2026-11-02T10:00:00Z" });
    expect(await prepare(seller, "2026-12-02T10:00:00Z")).toMatchObject({
      ok: false,
      reason: "payout_frozen",
    });

    // A dispute line for the sale already on it is held, once however often the event repeats.
    const [onPayout] = await linesOf(first.payout.id);
    const heldFor = onPayout?.paymentId as string;
    const event = `evt_${randomUUID()}`;
    const post = () =>
      adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
        legalEntityId: seller,
        paymentId: heldFor,
        amount: "-25.00",
        kind: "dispute",
        sourceEventId: event,
        note: "Dispute fixture",
      });
    await post();
    await post();
    expect(await scheduled(seller)).toHaveLength(1);
    expect(await linesOf(first.payout.id)).toHaveLength(1);
    const held = await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seller));
    expect(held).toHaveLength(1);
    expect(held[0]).toMatchObject({
      payoutId: null,
      kind: "dispute",
      amount: "-25.00",
      heldCause: "dispute",
    });

    // The transfer is settled and the payout leaves open: the next one opens with the held line.
    await db
      .update(payout)
      .set({ status: "in_transit", failureReason: null })
      .where(eq(payout.id, first.payout.id));
    const next = await prepare(seller, "2026-12-03T10:00:00Z");
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.created).toBe(true);
    const lines = await linesOf(next.payout.id);
    expect(lines.map((l) => l.kind).sort()).toEqual(["dispute", "sale"]);
    expect(next.payout).toMatchObject({ grossAmount: "975.00", netAmount: "875.00" });
    expect(
      (await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seller))).length,
    ).toBe(0);
  });

  it("a dispute line held while the payout was being paid and the same payment's reinstated line after it left make one line", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const [onPayout] = await linesOf(first.payout.id);
    const paymentId = onPayout?.paymentId as string;
    await db
      .update(payout)
      .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
      .where(eq(payout.id, first.payout.id));
    const post = (amount: string) =>
      adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
        legalEntityId: seller,
        paymentId,
        amount,
        kind: "dispute",
        sourceEventId: `evt_${randomUUID()}`,
        note: "Dispute fixture",
      });
    // Funds withdrawn while the payout is being paid: held.
    await post("-25.00");
    // The payout is settled and leaves open; the funds are reinstated before anything opens one.
    await db
      .update(payout)
      .set({ status: "in_transit", failureReason: null })
      .where(eq(payout.id, first.payout.id));
    await post("25.00");
    const open = await scheduled(seller);
    expect(open).toHaveLength(1);
    const lines = (await linesOf(open[0]?.id as string)).filter((l) => l.kind === "dispute");
    // One line for the payment: the withdrawal and the reinstatement net to nothing.
    expect(lines).toHaveLength(1);
    expect(Number(lines[0]?.amount)).toBe(0);
    expect(
      (await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seller))).length,
    ).toBe(0);
  });

  it("opens a payout for a seller whose only waiting money is a line held while the last one was being paid", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const [onPayout] = await linesOf(first.payout.id);
    await db
      .update(payout)
      .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
      .where(eq(payout.id, first.payout.id));
    await adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
      legalEntityId: seller,
      paymentId: onPayout?.paymentId as string,
      amount: "-30.00",
      kind: "dispute",
      sourceEventId: `evt_${randomUUID()}`,
      note: "Dispute fixture",
    });
    await db
      .update(payout)
      .set({ status: "in_transit", failureReason: null })
      .where(eq(payout.id, first.payout.id));
    // No sale is waiting; the held line alone brings the seller into the next hourly pass.
    expect(await repo.listLegalEntityIdsWithHeldLines()).toContain(seller);
    const opened = await prepare(seller, "2026-12-02T10:00:00Z");
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.created).toBe(true);
    expect(opened.payout).toMatchObject({ grossAmount: "-30.00", netAmount: "-30.00" });
    expect((await linesOf(opened.payout.id)).map((l) => l.kind)).toEqual(["dispute"]);
    expect(await repo.hasHeldLines(seller)).toBe(false);
  });

  it("a sale whose dispute was lost joins and nets against the dispute line already on the seller's ledger", async () => {
    const seller = await newSeller();
    const paymentId = await sale({ seller, paidAt: "2026-11-01T10:00:00Z", hammer: 1_000 });
    const caseId = randomUUID();
    await db.execute(sql`
      insert into dispute_case (id, stripe_dispute_id, stripe_charge_id, currency, status,
                                allocation_state, amount_pence, stripe_created_at, last_event_at)
      values (${caseId}, ${`dp_${caseId}`}, ${`ch_${caseId}`}, 'gbp', 'needs_response', 'allocated',
              100000, now(), now())`);
    await db.execute(
      sql`insert into dispute_case_candidate (case_id, payment_id) values (${caseId}, ${paymentId})`,
    );
    try {
      // The dispute opens before the sale joins: the sale waits, and the funds Stripe withdrew put
      // the seller's share on their ledger as a dispute line.
      expect(await prepare(seller, "2026-12-01T10:00:00Z")).toMatchObject({
        ok: false,
        reason: "no_pending_payments",
      });
      await adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
        legalEntityId: seller,
        paymentId,
        amount: "-900.00",
        kind: "dispute",
        sourceEventId: `evt_${randomUUID()}`,
        note: "Dispute funds withdrawn",
      });
      // The dispute is lost: nothing comes back, and the sale is no longer held up.
      await db.execute(sql`update dispute_case set status = 'lost' where id = ${caseId}`);
      const result = await prepare(seller, "2026-12-02T10:00:00Z");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.payout.lines.map((l) => l.paymentId)).toEqual([paymentId]);
      // £1,000 sale less its £100 commission, less the £900 the dispute took: nothing to pay.
      expect(result.payout.netAmount).toBe("0.00");
    } finally {
      await db.execute(sql`delete from dispute_case_candidate where case_id = ${caseId}`);
      await db.execute(sql`delete from dispute_case where id = ${caseId}`);
    }
  });

  it("takes back the lines held while a payout was frozen when it is open again, and reports what is held", async () => {
    const seller = await newSeller();
    await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const [onPayout] = await linesOf(first.payout.id);
    await db
      .update(payout)
      .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
      .where(eq(payout.id, first.payout.id));
    await adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
      legalEntityId: seller,
      paymentId: onPayout?.paymentId as string,
      amount: "-25.00",
      kind: "dispute",
      sourceEventId: `evt_${randomUUID()}`,
      note: "Dispute fixture",
    });
    expect(await repo.listHeldLineTotals(seller)).toEqual([
      { legalEntityId: seller, lines: 1, amount: "-25.00" },
    ]);
    expect((await repo.listHeldLineTotals()).map((row) => row.legalEntityId)).toContain(seller);
    // Stripe says the transfer never existed: the payout is open again. The status write takes no
    // lock and moves no line; the next run that reaches the payout under its locks takes them back,
    // so it cannot be paid without them.
    await repo.updateStatus(first.payout.id, { status: "scheduled", failureReason: null });
    expect(await repo.listHeldLineTotals(seller)).toHaveLength(1);
    await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 500 });
    const second = await prepare(seller, "2026-12-02T10:00:00Z");
    expect(second.ok).toBe(true);
    expect(await repo.listHeldLineTotals(seller)).toEqual([]);
    expect((await linesOf(first.payout.id)).map((l) => l.kind).sort()).toEqual([
      "dispute",
      "sale",
      "sale",
    ]);
    const [row] = await scheduled(seller);
    expect(row).toMatchObject({ grossAmount: "1475.00", netAmount: "1325.00" });
  });

  it("adds the refunds held while a payout was frozen together with the one it already has, and works its totals again", async () => {
    const seller = await newSeller();
    const paymentId = await sale({ seller, paidAt: "2026-11-01T10:00:00Z" });
    const first = await prepare(seller, "2026-12-01T10:00:00Z");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const refund = (amount: string) =>
      adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
        legalEntityId: seller,
        paymentId,
        amount,
        kind: "refund",
        sourceEventId: `evt_${randomUUID()}`,
        note: "Refund fixture",
      });
    // A part refund before the freeze lands on the payout; the second, while frozen, is held.
    await refund("-100.00");
    await db
      .update(payout)
      .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
      .where(eq(payout.id, first.payout.id));
    await refund("-50.00");
    expect(await repo.listHeldLineTotals(seller)).toEqual([
      { legalEntityId: seller, lines: 1, amount: "-45.00" },
    ]);
    await repo.updateStatus(first.payout.id, { status: "scheduled", failureReason: null });
    await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 500 });
    expect((await prepare(seller, "2026-12-02T10:00:00Z")).ok).toBe(true);
    expect(await repo.listHeldLineTotals(seller)).toEqual([]);
    const refunds = (await linesOf(first.payout.id)).filter((l) => l.kind === "refund");
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ amount: "-135.00", buyerRefundPence: 15_000 });
    const [row] = await scheduled(seller);
    expect(row).toMatchObject({ grossAmount: "1365.00" });
  });

  it("a group dispute and a run for the same sellers never wait on each other's locks", async () => {
    for (let round = 0; round < 4; round += 1) {
      const [a, b] = [await newSeller(), await newSeller()];
      const paymentA = await sale({ seller: a, paidAt: "2026-11-01T10:00:00Z" });
      const paymentB = await sale({ seller: b, paidAt: "2026-11-01T10:00:00Z" });
      await Promise.all([prepare(a, "2026-12-01T10:00:00Z"), prepare(b, "2026-12-01T10:00:00Z")]);
      const group = runner.runInTransaction(async (tx) => {
        // As a dispute over a group charge does: every seller's payout before any is moved.
        await adjustments.lockOpenPayoutsForSellers({ legalEntityIds: [b, a], tx });
        for (const [seller, paymentId] of [
          [a, paymentA],
          [b, paymentB],
        ] as const) {
          await adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
            legalEntityId: seller,
            paymentId,
            amount: "-5.00",
            kind: "dispute",
            sourceEventId: `evt_${randomUUID()}`,
            note: "Group dispute fixture",
            tx,
          });
        }
      });
      await sale({ seller: a, paidAt: "2026-11-02T10:00:00Z" });
      await sale({ seller: b, paidAt: "2026-11-02T10:00:00Z" });
      // Neither side deadlocks: both finish, and each seller still has one open payout.
      await Promise.all([
        group,
        prepare(a, "2026-12-02T10:00:00Z"),
        prepare(b, "2026-12-02T10:00:00Z"),
      ]);
      expect(await scheduled(a)).toHaveLength(1);
      expect(await scheduled(b)).toHaveLength(1);
    }
  });

  describe("against a transfer that starts at the same time", () => {
    const store: { amount: number; transfer_group: string }[] = [];
    const stripe = {
      charges: { retrieve: async () => ({ currency: "gbp" }) },
      transfers: {
        list: async () => ({ data: [], has_more: false }),
        create: async (params: { amount: number; transfer_group: string }) => {
          await new Promise((resolve) => setTimeout(resolve, 25));
          store.push(params);
          return { ...params, id: `tr_prepare_${randomUUID().slice(0, 8)}` };
        },
      },
    };
    const transfers = new ConnectTransferInitiationService(
      { warn: () => {}, error: () => {}, info: () => {} } as never,
      {
        findLegalEntityById: async () => ({ stripeConnectAccountId: "acct_prepare" }),
        findStripeChargeIdByPaymentId: async () => `ch_prepare_${run}`,
      } as never,
      { get: () => stripe } as never,
      { syncAccountFromStripe: async () => ({ ready: true }) } as never,
      repo,
      { publish: async () => undefined } as never,
      undefined,
      { runner, events: { withTx: () => ({ publish: async () => undefined }) } as never },
    );

    it("a transfer that leaves the payout scheduled never deadlocks with a run, and the held lines rejoin at the next run", async () => {
      for (const branch of ["paid_outside_stripe", "kept_scheduled"] as const) {
        for (let round = 0; round < 3; round += 1) {
          const seller = await newSeller();
          const paymentId = await sale({
            seller,
            paidAt: "2026-11-01T10:00:00Z",
            ...(branch === "paid_outside_stripe" ? { receivedOn: "2026-11-01" } : {}),
          });
          const first = await prepare(seller, "2026-12-01T10:00:00Z");
          expect(first.ok).toBe(true);
          if (!first.ok) return;
          await db
            .update(payout)
            .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
            .where(eq(payout.id, first.payout.id));
          await adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
            legalEntityId: seller,
            paymentId,
            amount: "-5.00",
            kind: "dispute",
            sourceEventId: `evt_${randomUUID()}`,
            note: "Dispute fixture",
          });
          await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 500 });
          // The unknown-outcome reason is cleared as the transfer starts, as staff do after checking.
          await db
            .update(payout)
            .set({ failureReason: null })
            .where(eq(payout.id, first.payout.id));
          // Both settle: neither waits on a lock the other holds while it waits for this one.
          await Promise.all([
            transfers.initiateTransfer(first.payout.id, { keepScheduledOnTransferFailure: true }),
            prepare(seller, "2026-12-02T10:00:00Z"),
          ]);
          // The next run takes anything still held back, and the seller has one open payout.
          await prepare(seller, "2026-12-03T10:00:00Z");
          expect(await repo.listHeldLineTotals(seller)).toEqual([]);
          expect((await scheduled(seller)).length).toBeLessThanOrEqual(1);
        }
      }
    });

    it("a line lands before the amount is read or on the next payout: the amount sent is the payout's", async () => {
      for (let round = 0; round < 4; round += 1) {
        const seller = await newSeller();
        await sale({ seller, paidAt: "2026-11-01T10:00:00Z", hammer: 1_000 });
        const first = await prepare(seller, "2026-12-01T10:00:00Z");
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 500 });
        store.length = 0;
        const [sent] = await Promise.all([
          transfers.initiateTransfer(first.payout.id, { keepScheduledOnTransferFailure: true }),
          prepare(seller, "2026-12-02T10:00:00Z"),
        ]);
        // The transfer may lose the race for the payout's row to the run, and then refuses; what
        // holds either way is that nothing was sent that the payout did not hold.
        if (!sent.ok) {
          expect(store).toHaveLength(0);
          continue;
        }
        const [row] = await db.select().from(payout).where(eq(payout.id, first.payout.id));
        const lines = await linesOf(first.payout.id);
        const net = lines.reduce((sum, l) => sum + Math.round(Number(l.amount) * 90), 0);
        // What Stripe was told to send is what the payout held when it stopped taking lines.
        expect(store).toHaveLength(1);
        expect(store[0]?.amount).toBe(Math.round(Number(row?.netAmount) * 100));
        expect(Math.round(Number(row?.netAmount) * 100)).toBe(net);
        // No line was added after the payout stopped taking them.
        expect(row?.frozenAt).toBeInstanceOf(Date);
        for (const line of lines) {
          expect((row?.frozenAt as Date).getTime()).toBeGreaterThanOrEqual(
            line.createdAt.getTime(),
          );
        }
        // A sale that missed it is on the seller's next open payout.
        const open = await scheduled(seller);
        expect(open.length).toBeLessThanOrEqual(1);
        const sold = lines.length + (open[0] ? (await linesOf(open[0].id)).length : 0);
        expect(sold).toBe(2);
      }
    });
  });

  describe("moving a lot to the next payout and back", () => {
    const move = (payoutId: string, lineId: string, reason = "Query on the lot") =>
      moveLineToNextPayout(deps, { payoutId, lineId, reason, actorUserId: userId });
    const back = (lineId: string, reason = "Query settled") =>
      moveHeldLineBack(deps, { lineId, reason, actorUserId: userId });
    const saleLine = async (paymentId: string) =>
      (
        await db
          .select()
          .from(payoutLine)
          .where(and(eq(payoutLine.paymentId, paymentId), eq(payoutLine.kind, "sale")))
      )[0] as typeof payoutLine.$inferSelect;
    const netOf = async (payoutId: string) =>
      (await db.select().from(payout).where(eq(payout.id, payoutId)))[0]?.netAmount;

    async function openWith(seller: string, hammers: number[]) {
      const sales: string[] = [];
      for (const hammer of hammers) {
        sales.push(await sale({ seller, paidAt: "2026-11-01T10:00:00Z", hammer }));
      }
      const result = await prepare(seller, "2026-12-01T10:00:00Z");
      if (!result.ok) throw new Error(result.reason);
      return { payoutId: result.payout.id, sales };
    }

    it("holds the lot for the next payout, takes it out of the figures, keeps its dates, and moves it back", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const target = await saleLine(sales[0] as string);
      const before = target.payBy;
      const moved = await move(payoutId, target.id);
      expect(moved.ok).toBe(true);
      const held = await saleLine(sales[0] as string);
      expect(held).toMatchObject({
        payoutId: null,
        heldLegalEntityId: seller,
        heldCause: "staff",
        heldReason: "Query on the lot",
        payBy: before,
      });
      expect(await netOf(payoutId)).toBe("450.00");
      // The hourly step does not put it straight back: it waits for the next payout.
      await sale({ seller, paidAt: "2026-11-02T10:00:00Z", hammer: 100 });
      await prepare(seller, "2026-12-02T10:00:00Z");
      expect((await saleLine(sales[0] as string)).payoutId).toBeNull();

      const returned = await back(target.id);
      expect(returned.ok).toBe(true);
      expect((await saleLine(sales[0] as string)).payoutId).toBe(payoutId);
      expect((await saleLine(sales[0] as string)).payBy).toBe(before);
      // The £100 sale the hourly step added meanwhile is on it too.
      expect(await netOf(payoutId)).toBe("1440.00");
      expect(published).toEqual(
        expect.arrayContaining(["payout.line_deferred", "payout.line_returned"]),
      );
    });

    it("needs a reason, and refuses a lot that is not on that payout", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000]);
      const target = await saleLine(sales[0] as string);
      expect(await move(payoutId, target.id, "  ")).toMatchObject({
        ok: false,
        refusal: { code: "reason_required" },
      });
      const other = await newSeller();
      const elsewhere = await openWith(other, [200]);
      expect(await move(elsewhere.payoutId, target.id)).toMatchObject({
        ok: false,
        refusal: { code: "not_on_payout" },
      });
      expect((await saleLine(sales[0] as string)).payoutId).toBe(payoutId);
    });

    it("refuses while the payout is being paid, and never moves a lot with a transfer", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const first = await saleLine(sales[0] as string);
      const second = await saleLine(sales[1] as string);
      await db
        .update(payout)
        .set({ failureReason: "stripe_transfer_outcome_unknown: api_error - dropped" })
        .where(eq(payout.id, payoutId));
      expect(await move(payoutId, first.id)).toMatchObject({
        ok: false,
        refusal: { code: "payout_frozen" },
      });
      await db.update(payout).set({ failureReason: null }).where(eq(payout.id, payoutId));
      await db.execute(sql`
        insert into payout_disbursement (payout_id, method, status, line_id, amount_minor, stripe_transfer_id)
        values (${payoutId}, 'stripe', 'created', ${second.id}, 45000, ${`tr_${randomUUID()}`})`);
      expect(await move(payoutId, second.id)).toMatchObject({
        ok: false,
        refusal: { code: "transfer_created" },
      });
      await db.execute(sql`delete from payout_disbursement where payout_id = ${payoutId}`);
      expect((await move(payoutId, first.id)).ok).toBe(true);
    });

    it("a second move of the same lot, or a second move back, is refused and audits nothing", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const target = await saleLine(sales[0] as string);
      expect((await move(payoutId, target.id)).ok).toBe(true);
      const before = published.length;
      // Held now: it is not on the payout any more, and nothing is written.
      expect(await move(payoutId, target.id)).toMatchObject({
        ok: false,
        refusal: { code: "not_on_payout" },
      });
      expect((await back(target.id)).ok).toBe(true);
      expect(await back(target.id)).toMatchObject({ ok: false, refusal: { code: "not_held" } });
      // Only the two real moves were audited.
      expect(published.slice(before)).toEqual(["payout.line_returned"]);
    });

    it("says there is no open payout to move a lot back into, in its own words", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const target = await saleLine(sales[0] as string);
      expect((await move(payoutId, target.id)).ok).toBe(true);
      await db.update(payout).set({ status: "in_transit" }).where(eq(payout.id, payoutId));
      const refused = await back(target.id);
      expect(refused).toMatchObject({ ok: false, refusal: { code: "no_open_payout" } });
      if (!refused.ok)
        expect(refused.refusal.message).toBe(
          "The seller has no open payout to move this lot into.",
        );
    });

    it("takes the lot's dispute lines with it, and holds one that arrives while the lot is held", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const paymentId = sales[0] as string;
      const dispute = (amount: string) =>
        adjustments.addPaymentLineToOpenPayoutOrCreateClawbackFull({
          legalEntityId: seller,
          paymentId,
          amount,
          kind: "dispute",
          sourceEventId: `evt_${randomUUID()}`,
          note: "Dispute fixture",
        });
      await dispute("-40.00");
      expect(await netOf(payoutId)).toBe("1310.00");
      const target = await saleLine(paymentId);
      expect((await move(payoutId, target.id)).ok).toBe(true);
      // The other lot's £450 is all that is left on the payout.
      expect(await netOf(payoutId)).toBe("450.00");
      await dispute("-10.00");
      expect(await netOf(payoutId)).toBe("450.00");
      const heldLines = await db
        .select()
        .from(payoutLine)
        .where(eq(payoutLine.heldLegalEntityId, seller));
      expect(heldLines.map((l) => [l.kind, l.amount]).sort()).toEqual([
        ["dispute", "-50.00"],
        ["sale", "1000.00"],
      ]);
      expect((await back(target.id)).ok).toBe(true);
      // Back together they net: £900 for the lot less the £50 the dispute took, and the other lot.
      expect(await netOf(payoutId)).toBe("1300.00");
      expect(
        (await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seller))).length,
      ).toBe(0);
    });

    it("a held lot joins the payout that opens after its payout is paid", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000, 500]);
      const target = await saleLine(sales[0] as string);
      expect((await move(payoutId, target.id)).ok).toBe(true);
      await db.update(payout).set({ status: "in_transit" }).where(eq(payout.id, payoutId));
      const next = await prepare(seller, "2026-12-03T10:00:00Z");
      expect(next.ok).toBe(true);
      if (!next.ok) return;
      expect(next.created).toBe(true);
      expect((await saleLine(sales[0] as string)).payoutId).toBe(next.payout.id);
      expect(next.payout).toMatchObject({ netAmount: "900.00" });
    });

    it("will not move a lot back while its dispute is open", async () => {
      const seller = await newSeller();
      const { payoutId, sales } = await openWith(seller, [1_000]);
      const paymentId = sales[0] as string;
      const target = await saleLine(paymentId);
      expect((await move(payoutId, target.id)).ok).toBe(true);
      const caseId = randomUUID();
      await db.execute(sql`
        insert into dispute_case (id, stripe_dispute_id, stripe_charge_id, currency, status,
                                  allocation_state, amount_pence, stripe_created_at, last_event_at)
        values (${caseId}, ${`dp_${caseId}`}, ${`ch_${caseId}`}, 'gbp', 'needs_response', 'allocated',
                1000, now(), now())`);
      await db.execute(
        sql`insert into dispute_case_candidate (case_id, payment_id) values (${caseId}, ${paymentId})`,
      );
      try {
        expect(await back(target.id)).toMatchObject({
          ok: false,
          refusal: { code: "dispute_open" },
        });
      } finally {
        await db.execute(sql`delete from dispute_case_candidate where case_id = ${caseId}`);
        await db.execute(sql`delete from dispute_case where id = ${caseId}`);
      }
    });

    it("a move racing the hourly step leaves the lot in exactly one place", async () => {
      for (let round = 0; round < 3; round += 1) {
        const seller = await newSeller();
        const { payoutId, sales } = await openWith(seller, [1_000]);
        const target = await saleLine(sales[0] as string);
        await sale({ seller, paidAt: "2026-11-03T10:00:00Z", hammer: 100 });
        await Promise.all([move(payoutId, target.id), prepare(seller, "2026-12-02T10:00:00Z")]);
        const rows = await db
          .select()
          .from(payoutLine)
          .where(and(eq(payoutLine.paymentId, sales[0] as string), eq(payoutLine.kind, "sale")));
        expect(rows).toHaveLength(1);
        const open = await scheduled(seller);
        expect(open).toHaveLength(1);
        const total = (await linesOf(open[0]?.id as string))
          .filter((l) => l.kind === "sale")
          .reduce((n, l) => n + Number(l.amount), 0);
        expect(Number(open[0]?.grossAmount)).toBe(total);
      }
    });
  });
});
