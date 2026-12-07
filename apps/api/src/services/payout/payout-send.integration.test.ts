import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { payout, payoutDisbursement, payoutLine } from "@auction/db/schema";
import {
  PayoutSendRecovery,
  PayoutSendService,
  PayoutTransferConfirmation,
} from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzlePayoutSendRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { FakeStripe, PayoutSendFixtures } from "../../testing/payout-send-fixtures.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

export type RecordedEvent = { eventType: string; aggregateId: string; payload: unknown };

/** The send service on a real database and a fake Stripe, with the events it wrote. */
function buildSendService(db: Database, stripe: FakeStripe) {
  const runner = new DrizzleTransactionRunner(db);
  const events: RecordedEvent[] = [];
  const sink = {
    withTx: () => ({
      publish: async (event: RecordedEvent) => {
        events.push(event);
      },
    }),
  };
  const sendRepoForTx = (tx: Database) => new DrizzlePayoutSendRepository(tx);
  const payoutRepoForTx = (tx: Database) => new DrizzlePayoutRepository(tx);
  const service = new PayoutSendService({
    log: { warn: () => {}, error: () => {}, info: () => {} } as never,
    runner,
    payoutRepo: new DrizzlePayoutRepository(db),
    payoutRepoForTx,
    sendRepo: new DrizzlePayoutSendRepository(db),
    sendRepoForTx,
    connectRepo: {
      findLegalEntityById: async () => ({
        stripeConnectAccountId: "acct_fake4821",
        stripeConnectPayoutsEnabled: true,
        stripeConnectRequirementsCurrentlyDue: [],
        stripeConnectRequirementsErrors: [],
        stripeConnectDisabledReason: null,
      }),
      findStripeChargeIdByPaymentId: async () => null,
    } as never,
    accountSync: { syncAccountFromStripe: async () => ({ ready: true }) } as never,
    stripeFactory: { get: () => stripe.client as never },
    events: sink as never,
    // The fake answers at once; waiting between repeats would only slow the tests.
    retry: (run) => run(),
  });
  const confirmation = new PayoutTransferConfirmation({
    runner,
    payoutRepoForTx,
    sendRepoForTx,
    events: sink as never,
  });
  const alerts = { stalled: vi.fn(async () => {}), outcomeUnknown: vi.fn(async () => {}) };
  const recovery = new PayoutSendRecovery({
    send: service,
    sendRepo: new DrizzlePayoutSendRepository(db),
    payoutRepo: new DrizzlePayoutRepository(db),
    alerts,
    log: { warn: () => {} },
  });
  return {
    service,
    confirmation,
    recovery,
    alerts,
    events,
    runner,
    repo: new DrizzlePayoutRepository(db),
  };
}

/**
 * Paying a payout through Stripe, one transfer per sale line, on a real database and a fake Stripe:
 * each transfer exists once however often the send runs, a lost answer is found again and never
 * sent twice, a refused line leaves the rest sent and can be retried alone, and the send takes its
 * locks in the order everything else does, so a racing refund, a second send or Stripe's own event
 * can neither deadlock it nor pay a line twice.
 */
describe.skipIf(!HAS_DB)("Pay a payout with Stripe (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const run = randomUUID().slice(0, 8);
  const userId = `payout-send-${run}`;
  const fixtures = new PayoutSendFixtures(db, userId, run);

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Payout Send", email: `${userId}@integration.test` },
    ]);
  });

  afterEach(async () => {
    await fixtures.quiet();
  });

  afterAll(async () => {
    await fixtures.cleanup();
    await deleteIdentityUserFixtures(db, [userId]);
  });

  function stripeFor(seeded: { sales: Array<{ chargeId: string }> }): FakeStripe {
    const stripe = new FakeStripe();
    for (const sale of seeded.sales)
      stripe.charges.set(sale.chargeId, { amount: 10_000, refunded: 0 });
    return stripe;
  }

  const rowsOf = (payoutId: string) =>
    db
      .select()
      .from(payoutDisbursement)
      .where(eq(payoutDisbursement.payoutId, payoutId))
      .orderBy(asc(payoutDisbursement.createdAt), asc(payoutDisbursement.attempt));
  const payoutOf = async (payoutId: string) =>
    (await db.select().from(payout).where(eq(payout.id, payoutId)))[0];

  it("sends one transfer per sale, each from its own charge, and the payout is in transit", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);

    const requested = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      expectedNetAmount: "285.00",
      retry: false,
    });
    expect(requested).toMatchObject({ ok: true, transfers: 3 });
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");

    const done = await service.execute(seeded.payoutId);

    expect(done).toMatchObject({ state: "settled", payout: { status: "in_transit" } });
    expect(stripe.transfers).toHaveLength(3);
    expect(stripe.transfers.map((t) => t.source_transaction).sort()).toEqual(
      seeded.sales.map((s) => s.chargeId).sort(),
    );
    expect(stripe.transfers.every((t) => t.amount === 9_500)).toBe(true);
    expect(stripe.transfers[0]?.transfer_group).toBe(`payout:${seeded.payoutId}`);
    const rows = await rowsOf(seeded.payoutId);
    expect(rows.map((r) => r.status)).toEqual(["created", "created", "created"]);
    expect(rows.every((r) => r.idempotencyKey?.startsWith(`payout:${seeded.payoutId}:line:`))).toBe(
      true,
    );
    // The payout carries no transfer ID of its own: its transfers are the disbursements.
    expect((await payoutOf(seeded.payoutId))?.stripeTransferId).toBeNull();
  });

  it("is paid once Stripe has confirmed every transfer, whatever order the events come in", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const { service, confirmation } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);

    const [first, second] = stripe.transfers;
    const factsOf = (t: NonNullable<typeof first>) => ({
      stripeTransferId: t.id,
      disbursementId: t.metadata.disbursementId ?? null,
      amountMinor: t.amount,
      occurredAt: new Date(),
    });
    const one = await confirmation.recordTransferCreated(factsOf(second as never));
    expect(one).toMatchObject({ known: true, becamePaid: false });
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    // The same event twice adds nothing.
    await confirmation.recordTransferCreated(factsOf(second as never));
    const two = await confirmation.recordTransferCreated(factsOf(first as never));

    expect(two).toMatchObject({ known: true, becamePaid: true });
    const after = await payoutOf(seeded.payoutId);
    expect(after).toMatchObject({ status: "paid", paidMethod: "stripe" });
  });

  it("ignores a transfer that is not a payout transfer and one of the single-transfer path", async () => {
    const { confirmation } = buildSendService(db, new FakeStripe());
    await expect(
      confirmation.recordTransferCreated({
        stripeTransferId: "tr_other",
        disbursementId: null,
        amountMinor: 100,
        occurredAt: new Date(),
      }),
    ).resolves.toEqual({ known: false });
  });

  it("makes each transfer once when two presses race, and one is turned away", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    stripe.delayMs = 30;
    const first = buildSendService(db, stripe).service;
    const second = buildSendService(db, stripe).service;
    const press = (service: typeof first) =>
      service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    const [a, b] = await Promise.all([press(first), press(second)]);

    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const refused = [a, b].find((r) => !r.ok);
    expect(refused).toMatchObject({ ok: false, reason: "payout_state_changed" });
    const winner = a.ok ? first : second;
    await winner.execute(seeded.payoutId);
    expect(stripe.transfers).toHaveLength(2);
  });

  it("makes each transfer once when the send runs twice at once, with no deadlock", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = stripeFor(seeded);
    stripe.delayMs = 20;
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    await Promise.all([service.execute(seeded.payoutId), service.execute(seeded.payoutId)]);

    expect(stripe.transfers).toHaveLength(3);
    const rows = await rowsOf(seeded.payoutId);
    expect(rows.filter((r) => r.status === "created")).toHaveLength(3);
    // However the two interleaved, the same key is never used for two different transfers.
    const keys = stripe.creates.map((c) => c.key);
    expect(new Set(keys).size).toBe(3);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
  });

  it("finds a transfer whose answer was lost, and never sends it again", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    // Stripe makes the first transfer and the answer never arrives.
    let lost = false;
    stripe.behave = () => {
      if (lost) return "ok";
      lost = true;
      return "lose_response";
    };
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    const first = await service.execute(seeded.payoutId);

    // The payout waits: nothing is decided until Stripe says, and nothing is sent again.
    expect(first).toMatchObject({ state: "waiting" });
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
    const unknown = (await rowsOf(seeded.payoutId)).filter((r) => r.status === "outcome_unknown");
    expect(unknown).toHaveLength(1);
    expect(stripe.transfers).toHaveLength(2);

    const second = await service.execute(seeded.payoutId);

    expect(second).toMatchObject({ state: "settled", payout: { status: "in_transit" } });
    expect(stripe.transfers).toHaveLength(2);
    const rows = await rowsOf(seeded.payoutId);
    expect(rows.map((r) => r.status)).toEqual(["created", "created"]);
    // Each line has exactly one row: an unknown outcome is never retried under a new key.
    expect(new Set(rows.map((r) => r.lineId)).size).toBe(2);
  });

  it("leaves a transfer Stripe never received unknown, and sends nothing under a new key", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    await service.execute(seeded.payoutId);
    await service.execute(seeded.payoutId);

    const rows = await rowsOf(seeded.payoutId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("outcome_unknown");
    expect(rows[0]?.attempt).toBe(1);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
  });

  it("resumes a transfer written but never asked for, under its own key", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    // A job died between writing the row and asking Stripe.
    const sale = seeded.sales[0];
    const key = `payout:${seeded.payoutId}:line:${sale?.lineId}:9500:1`;
    await db.insert(payoutDisbursement).values({
      payoutId: seeded.payoutId,
      method: "stripe",
      status: "pending",
      lineId: sale?.lineId,
      amountMinor: 9_500,
      attempt: 1,
      idempotencyKey: key,
      sourceChargeId: sale?.chargeId,
    });

    const done = await service.execute(seeded.payoutId);

    expect(done).toMatchObject({ state: "settled" });
    expect(stripe.creates.map((c) => c.key)).toEqual([key]);
    expect(await rowsOf(seeded.payoutId)).toHaveLength(1);
  });

  it("keeps the lines sent when another is refused, then sends only that line on retry", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = stripeFor(seeded);
    const refusedLine = [...seeded.sales].map((s) => s.lineId).sort()[1] as string;
    let refuseOnce = true;
    stripe.behave = (params) => {
      if (refuseOnce && params.metadata.lineId === refusedLine) {
        refuseOnce = false;
        return "refuse";
      }
      return "ok";
    };
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    const first = await service.execute(seeded.payoutId);

    expect(first).toMatchObject({ state: "settled", payout: { status: "failed" } });
    expect((first as { message: string }).message).toBe(
      "£190.00 of £285.00 sent · 1 transfer not sent",
    );
    expect(stripe.transfers).toHaveLength(2);

    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
    });
    expect(retry).toMatchObject({ ok: true, transfers: 1 });
    const second = await service.execute(seeded.payoutId);

    expect(second).toMatchObject({ state: "settled", payout: { status: "in_transit" } });
    expect(stripe.transfers).toHaveLength(3);
    const rows = await rowsOf(seeded.payoutId);
    const ofLine = rows.filter((r) => r.lineId === refusedLine);
    expect(ofLine.map((r) => [r.attempt, r.status])).toEqual([
      [1, "failed"],
      [2, "created"],
    ]);
    expect(ofLine[1]?.idempotencyKey).not.toBe(ofLine[0]?.idempotencyKey);
  });

  it("never sends a refused line again until a person presses retry, however often the send runs", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const [refusedLine, unknownLine] = seeded.sales.map((s) => s.lineId).sort();
    stripe.behave = (params) =>
      params.metadata.lineId === refusedLine ? "refuse" : "drop_request";
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    // One line refused, the other unknown: the payout waits for Stripe, and is run again twice.
    await service.execute(seeded.payoutId);
    await service.execute(seeded.payoutId);
    await service.execute(seeded.payoutId);

    const rows = await rowsOf(seeded.payoutId);
    expect(rows.filter((r) => r.lineId === refusedLine).map((r) => [r.attempt, r.status])).toEqual([
      [1, "failed"],
    ]);
    expect(rows.filter((r) => r.lineId === unknownLine).map((r) => [r.attempt, r.status])).toEqual([
      [1, "outcome_unknown"],
    ]);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
  });

  it("does not call a payout failed when a second send skips a line the first is sending", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = stripeFor(seeded);
    stripe.delayMs = 25;
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });

    const [a, b] = await Promise.all([
      service.execute(seeded.payoutId),
      service.execute(seeded.payoutId),
    ]);

    expect(stripe.transfers).toHaveLength(3);
    // Whichever finished last, the payout is in transit with every transfer: never failed.
    const settled = [a, b].filter((r) => r.state === "settled");
    expect(settled.length).toBeGreaterThanOrEqual(1);
    for (const result of settled) {
      expect(result).toMatchObject({ payout: { status: "in_transit" } });
    }
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
  });

  it("refuses a payout with a sale the buyer paid outside Stripe, creating nothing", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    // The buyer paid by hand: no charge, no intent, no group.
    const sale = seeded.sales[0];
    await db.execute(
      sql`UPDATE payment SET stripe_charge_id = NULL WHERE id = ${sale?.paymentId}::uuid`,
    );

    const outcome = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: false,
    });

    expect(outcome).toMatchObject({ ok: false });
    expect(stripe.transfers).toHaveLength(0);
    expect(stripe.creates).toHaveLength(0);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("scheduled");
    expect(await rowsOf(seeded.payoutId)).toHaveLength(0);
  });

  it("holds a lot whose buyer refund began after the press, and pays the rest", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const held = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1))[0];
    await fixtures.openRefundOn(held as never);

    const done = await service.execute(seeded.payoutId);

    expect(done).toMatchObject({ state: "settled", payout: { status: "in_transit" } });
    expect(stripe.transfers).toHaveLength(1);
    expect(stripe.transfers[0]?.source_transaction).not.toBe(held?.chargeId);
    const after = await payoutOf(seeded.payoutId);
    // Its figures are worked again from the lines it still holds.
    expect(after?.netAmount).toBe("95.00");
    const left = await db
      .select()
      .from(payoutLine)
      .where(and(eq(payoutLine.payoutId, seeded.payoutId)));
    expect(left).toHaveLength(1);
    const heldRows = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.heldLegalEntityId, seeded.sellerId));
    expect(heldRows.map((r) => r.id)).toEqual([held?.lineId]);
  });

  it("refuses a line its charge can no longer fund, after a refund, rather than ask Stripe", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    // Half the charge was refunded: it can fund £50.00 of the £95.00 owed.
    stripe.charges.set(seeded.sales[0]?.chargeId as string, { amount: 10_000, refunded: 5_000 });

    const outcome = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: false,
    });

    expect(outcome).toMatchObject({ ok: false, reason: "charge_too_small" });
    expect(stripe.creates).toHaveLength(0);
  });

  it("tells the single-transfer path that a payout already has per-line transfers", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    const { repo } = buildSendService(db, stripe);

    // The single-transfer path asks first: a payout with per-line transfers is not its to send.
    await expect(repo.hasLineTransfers(seeded.payoutId)).resolves.toBe(true);
  });

  it("does not deadlock with a refund that takes the payment, the slot and the payout in its order", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    stripe.delayMs = 10;
    const { service, runner } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const payment = seeded.sales[0]?.paymentId as string;

    const refundLike = runner.runInTransaction(async (tx) => {
      const r = new DrizzlePayoutRepository(tx);
      await r.lockPayment(payment);
      await r.lockOpenPayoutSlot(seeded.sellerId);
      await r.findByIdForUpdate(seeded.payoutId);
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    const [, done] = await Promise.all([refundLike, service.execute(seeded.payoutId)]);

    expect(done).toMatchObject({ state: "settled" });
    expect(stripe.transfers).toHaveLength(2);
  });
});

/**
 * Finishing a send that stopped. The sweep resumes a payout nothing has touched, the reconcile asks
 * Stripe again about transfers nobody answered, and neither ever sends a line under a new key while
 * its transfer may exist.
 */
describe.skipIf(!HAS_DB)("Finish a payout send that stopped (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const run = randomUUID().slice(0, 8);
  const userId = `payout-recover-${run}`;
  const fixtures = new PayoutSendFixtures(db, userId, run);

  beforeAll(async () => {
    await fixtures.closeStrays();
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Payout Recover", email: `${userId}@integration.test` },
    ]);
  });

  afterEach(async () => {
    await fixtures.quiet();
  });

  afterAll(async () => {
    await fixtures.cleanup();
    await deleteIdentityUserFixtures(db, [userId]);
  });

  const stripeFor = (seeded: { sales: Array<{ chargeId: string }> }) => {
    const stripe = new FakeStripe();
    for (const sale of seeded.sales)
      stripe.charges.set(sale.chargeId, { amount: 10_000, refunded: 0 });
    return stripe;
  };
  const rowsOf = (payoutId: string) =>
    db
      .select()
      .from(payoutDisbursement)
      .where(eq(payoutDisbursement.payoutId, payoutId))
      .orderBy(asc(payoutDisbursement.createdAt), asc(payoutDisbursement.attempt));
  const payoutOf = async (payoutId: string) =>
    (await db.select().from(payout).where(eq(payout.id, payoutId)))[0];
  const ageSend = async (payoutId: string, hours: number) => {
    await db.execute(
      sql`UPDATE payout SET send_requested_at = now() - make_interval(hours => ${hours}) WHERE id = ${payoutId}::uuid`,
    );
    await db.execute(
      sql`UPDATE payout_disbursement SET created_at = now() - make_interval(hours => ${hours}), updated_at = now() - make_interval(hours => ${hours}) WHERE payout_id = ${payoutId}::uuid`,
    );
  };

  it("sends again a payout whose send died after the press, and not one touched a moment ago", async () => {
    const fresh = await fixtures.payoutWithSales(1);
    const stale = await fixtures.payoutWithSales(2);
    const stripe = new FakeStripe();
    for (const sale of [...fresh.sales, ...stale.sales]) {
      stripe.charges.set(sale.chargeId, { amount: 10_000, refunded: 0 });
    }
    const { service, recovery } = buildSendService(db, stripe);
    await service.request({ payoutId: fresh.payoutId, actorUserId: userId, retry: false });
    await service.request({ payoutId: stale.payoutId, actorUserId: userId, retry: false });
    // Both pressed and neither sent: the process died. Only one has been waiting a while.
    await ageSend(stale.payoutId, 1);

    const summary = await recovery.sweep();

    expect(summary.failed).toBe(0);
    expect((await payoutOf(stale.payoutId))?.status).toBe("in_transit");
    expect((await payoutOf(fresh.payoutId))?.status).toBe("sending");
    expect(stripe.transfers).toHaveLength(2);
  });

  it("raises a payout the sweep could not finish, and sends nothing new for it", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service, recovery, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 1);

    const summary = await recovery.sweep();

    expect(summary.stillSending).toBeGreaterThanOrEqual(1);
    expect(alerts.stalled).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: seeded.payoutId }),
    );
    expect(await rowsOf(seeded.payoutId)).toHaveLength(1);
  });

  it("records a transfer Stripe made but never answered for, and settles the payout", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    let lost = false;
    stripe.behave = () => {
      if (lost) return "ok";
      lost = true;
      return "lose_response";
    };
    const { service, recovery } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");

    const summary = await recovery.reconcile();

    expect(summary.adopted).toBeGreaterThanOrEqual(1);
    expect(summary.failed).toBe(0);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    expect(stripe.transfers).toHaveLength(2);
    expect((await rowsOf(seeded.payoutId)).map((r) => r.status)).toEqual(["created", "created"]);
  });

  it("raises a transfer still unknown after an hour, and leaves it for a person", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service, recovery, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 2);

    await recovery.reconcile();

    expect(alerts.outcomeUnknown).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: seeded.payoutId, amountMinor: 9_500 }),
    );
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("outcome_unknown");
  });

  it("gives up on a transfer Stripe has not shown for a full day, then a retry sends the line again under a new key", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    let drop = true;
    stripe.behave = () => (drop ? "drop_request" : "ok");
    const { service, recovery } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 25);
    drop = false;

    const summary = await recovery.reconcile();

    expect(summary.expired).toBeGreaterThanOrEqual(1);
    const [first] = await rowsOf(seeded.payoutId);
    expect(first).toMatchObject({ status: "failed", attempt: 1 });
    expect(first?.failureReason).toContain("not_found_after_24h");
    // Settling the payout after the give-up left it failed, with the line free to be sent again.
    expect((await payoutOf(seeded.payoutId))?.status).toBe("failed");

    await db.execute(
      sql`UPDATE payout SET processed_at = now() - interval '1 hour' WHERE id = ${seeded.payoutId}::uuid`,
    );
    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
    });
    expect(retry).toMatchObject({ ok: true, transfers: 1 });
    await service.execute(seeded.payoutId);

    const rows = await rowsOf(seeded.payoutId);
    expect(rows.map((r) => [r.attempt, r.status])).toEqual([
      [1, "failed"],
      [2, "created"],
    ]);
    expect(rows[1]?.idempotencyKey).not.toBe(rows[0]?.idempotencyKey);
  });

  it("never gives up on a transfer whose lookup could not be made", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service, recovery } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 30);
    // Stripe cannot be asked.
    stripe.client.transfers.list = async () => {
      throw new (await import("stripe")).default.errors.StripeConnectionError({
        type: "api_error",
        message: "down",
      } as never);
    };

    const summary = await recovery.reconcile();

    expect(summary.alerted).toBeGreaterThanOrEqual(1);
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("outcome_unknown");
  });
});
