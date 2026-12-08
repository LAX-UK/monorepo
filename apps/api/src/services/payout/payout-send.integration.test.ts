import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { payout, payoutDisbursement, payoutLine } from "@auction/db/schema";
import {
  PayoutSendRecovery,
  PayoutSendRequeue,
  PayoutSendService,
  PayoutTransferConfirmation,
  UnappliedMoneyPayoutSendAlerts,
  UnappliedMoneyRecorder,
} from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzlePayoutSendRepository,
  DrizzleTransactionRunner,
  DrizzleUnappliedMoneyReader,
} from "@auction/persistence/repositories";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { FakeStripe, PayoutSendFixtures } from "../../testing/payout-send-fixtures.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

export type RecordedEvent = { eventType: string; aggregateId: string; payload: unknown };

/** One connection pool per role, so what a role may do is what the test proves, end to end. */
const roleDbs = new Map<string, Database>();
function roleDb(role: string): Database {
  const existing = roleDbs.get(role);
  if (existing) return existing;
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const url = process.env.DATABASE_URL!;
  const made = createDb(`${url}${url.includes("?") ? "&" : "?"}options=-c%20role%3D${role}`);
  roleDbs.set(role, made);
  return made;
}

/**
 * The send service on a real database and a fake Stripe, with the events it wrote. `asRole` builds
 * every part of it on connections that run as that database role (the worker's), with the real
 * event publisher (its contract checked), the real unapplied-money recorder behind the alerts and
 * real reads, so every read and write the send makes is proved against the role's grants.
 */
function buildSendService(db: Database, stripe: FakeStripe, options: { asRole?: string } = {}) {
  const conn = options.asRole ? roleDb(options.asRole) : db;
  const runner = new DrizzleTransactionRunner(conn);
  const events: RecordedEvent[] = [];
  const publisher = new DomainEventPublisher({ publishValidateMode: "enforce" });
  const sink = options.asRole
    ? {
        withTx: (tx: Database) => ({
          publish: async (event: RecordedEvent) => {
            events.push(event);
            const input = event as unknown as Record<string, unknown>;
            await publisher.publish(tx, { ...input, producer: "apps/worker" } as never);
          },
        }),
      }
    : {
        withTx: () => ({
          publish: async (event: RecordedEvent) => {
            events.push(event);
          },
        }),
      };
  const sendRepoForTx = (tx: Database) => new DrizzlePayoutSendRepository(tx);
  const payoutRepoForTx = (tx: Database) => new DrizzlePayoutRepository(tx);
  const alerts = options.asRole
    ? new UnappliedMoneyPayoutSendAlerts(
        runner,
        new UnappliedMoneyRecorder(new DrizzleUnappliedMoneyReader(conn), sink as never),
      )
    : {
        stalled: vi.fn(async () => {}),
        outcomeUnknown: vi.fn(async () => {}),
        lateTransfer: vi.fn(async () => {}),
      };
  const service = new PayoutSendService({
    log: { warn: () => {}, error: () => {}, info: () => {} } as never,
    runner,
    payoutRepo: new DrizzlePayoutRepository(conn),
    payoutRepoForTx,
    sendRepo: new DrizzlePayoutSendRepository(conn),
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
    alerts: alerts as never,
  });
  const recovery = new PayoutSendRecovery({
    send: service,
    sendRepo: new DrizzlePayoutSendRepository(conn),
    payoutRepo: new DrizzlePayoutRepository(conn),
    requeue: new PayoutSendRequeue({
      runner,
      payoutRepo: new DrizzlePayoutRepository(conn),
      payoutRepoForTx,
      sendRepoForTx,
      events: sink as never,
    }),
    alerts: alerts as never,
    log: { warn: () => {} },
  });
  return {
    service,
    confirmation,
    recovery,
    alerts: alerts as unknown as {
      stalled: ReturnType<typeof vi.fn>;
      outcomeUnknown: ReturnType<typeof vi.fn>;
      lateTransfer: ReturnType<typeof vi.fn>;
    },
    realAlerts: alerts,
    events,
    runner,
    repo: new DrizzlePayoutRepository(conn),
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
  const approverId = `payout-approver-${run}`;
  const fixtures = new PayoutSendFixtures(db, userId, run, approverId);

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Payout Send", email: `${userId}@integration.test` },
      { id: approverId, name: "Payout Approver", email: `${approverId}@integration.test` },
    ]);
  });

  afterEach(async () => {
    await fixtures.quiet();
  });

  afterAll(async () => {
    await fixtures.cleanup();
    await deleteIdentityUserFixtures(db, [userId, approverId]);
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
      "£190.00 of £285.00 sent · 1 transfer refused",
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
  it("retries a payout that failed before any transfer was written through the send, never the single-transfer path", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service, repo } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    // After the press the lot's charge is refunded: it can no longer fund what is owed.
    const chargeId = seeded.sales[0]?.chargeId as string;
    stripe.charges.set(chargeId, { amount: 10_000, refunded: 9_000 });

    const done = await service.execute(seeded.payoutId);

    expect(done).toMatchObject({ state: "settled", payout: { status: "failed" } });
    expect(await rowsOf(seeded.payoutId)).toHaveLength(0);
    // It carries the mark of the send, though it wrote no transfer: the old path refuses it.
    await expect(repo.hasLineTransfers(seeded.payoutId)).resolves.toBe(true);

    stripe.charges.set(chargeId, { amount: 10_000, refunded: 0 });
    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: "95.00",
    });
    expect(retry).toMatchObject({ ok: true, transfers: 1 });
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    expect(stripe.transfers).toHaveLength(1);
  });

  it("never treats a key already in use as a refusal when it resumes a transfer", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "in_use";
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const sale = seeded.sales[0];
    await db.insert(payoutDisbursement).values({
      payoutId: seeded.payoutId,
      method: "stripe",
      status: "pending",
      lineId: sale?.lineId,
      amountMinor: 9_500,
      attempt: 1,
      idempotencyKey: `payout:${seeded.payoutId}:line:${sale?.lineId}:9500:1`,
      sourceChargeId: sale?.chargeId,
    });

    await service.execute(seeded.payoutId);

    const rows = await rowsOf(seeded.payoutId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "outcome_unknown", attempt: 1 });
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
  });

  it("re-checks a transfer written and never asked for, and holds the lot rather than send it", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const [first] = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
    // Its job died ten minutes ago, and a buyer refund has begun on the lot since.
    await db.insert(payoutDisbursement).values({
      payoutId: seeded.payoutId,
      method: "stripe",
      status: "pending",
      lineId: first?.lineId,
      amountMinor: 9_500,
      attempt: 1,
      idempotencyKey: `payout:${seeded.payoutId}:line:${first?.lineId}:9500:1`,
      sourceChargeId: first?.chargeId,
    });
    await db.execute(
      sql`UPDATE payout_disbursement SET created_at = now() - interval '20 minutes' WHERE payout_id = ${seeded.payoutId}::uuid`,
    );
    await fixtures.openRefundOn(first as never);

    const done = await service.execute(seeded.payoutId);

    // The held lot's row may still exist at Stripe, so the payout waits on it rather than settle.
    expect(done).toMatchObject({ state: "waiting" });
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
    // Only the other lot was paid; the held lot's row is unknown, not failed, and stays live.
    expect(stripe.transfers).toHaveLength(1);
    expect(stripe.transfers[0]?.source_transaction).not.toBe(first?.chargeId);
    const rows = await rowsOf(seeded.payoutId);
    expect(rows.find((r) => r.lineId === first?.lineId)).toMatchObject({
      status: "outcome_unknown",
    });
  });

  it("never holds a lot that already has a transfer, whatever its payment now says", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const [sent, waiting] = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
    stripe.behave = (params) =>
      params.metadata.lineId === waiting?.lineId ? "drop_request" : "ok";
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await fixtures.openRefundOn(sent as never);

    await service.execute(seeded.payoutId);

    const held = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.heldLegalEntityId, seeded.sellerId));
    expect(held).toHaveLength(0);
    const onPayout = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.payoutId, seeded.payoutId));
    expect(onPayout).toHaveLength(2);
    expect((await payoutOf(seeded.payoutId))?.netAmount).toBe("190.00");
  });

  it("writes no stale amount when two sends race and a lot is held between them", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = stripeFor(seeded);
    stripe.delayMs = 15;
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const [held] = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
    await fixtures.openRefundOn(held as never);

    await Promise.all([service.execute(seeded.payoutId), service.execute(seeded.payoutId)]);

    // Two lots paid, each exactly what it is owed; the held lot's charge was never used.
    expect(stripe.transfers).toHaveLength(2);
    expect(stripe.transfers.every((t) => t.amount === 9_500)).toBe(true);
    expect(stripe.transfers.map((t) => t.source_transaction)).not.toContain(held?.chargeId);
    const after = await payoutOf(seeded.payoutId);
    expect(after).toMatchObject({ status: "in_transit", netAmount: "190.00" });
    const rows = await rowsOf(seeded.payoutId);
    expect(rows.filter((r) => r.status === "created")).toHaveLength(2);
  });

  it("never holds a lot while its create may still be in flight, and keeps its row live when it does", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const { service, repo } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const [first] = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
    // The worker's create for the first lot is in flight: Stripe has not made the transfer yet.
    let release: () => void = () => {};
    stripe.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const inFlight = service.execute(seeded.payoutId);
    await vi.waitFor(async () => {
      expect(await rowsOf(seeded.payoutId)).toHaveLength(1);
    });
    const [row] = await rowsOf(seeded.payoutId);
    // A buyer refund opens on that lot while the create is in flight.
    await fixtures.openRefundOn(first as never);

    // The reconcile leaves a row this young alone: its request may well be live.
    const { recovery } = buildSendService(db, stripe);
    await recovery.reconcile();
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("pending");
    expect(
      await db.select().from(payoutLine).where(eq(payoutLine.heldLegalEntityId, seeded.sellerId)),
    ).toHaveLength(0);

    // Well past the longest a request can take, with the refund open: the lot is held and the row
    // stays live as unknown, never failed, so nothing treats the lot as unpaid.
    await db.execute(
      sql`UPDATE payout_disbursement SET created_at = now() - interval '20 minutes' WHERE id = ${row?.id}::uuid`,
    );
    await service.resumePending(row?.id as string, new Date());
    const [held] = await rowsOf(seeded.payoutId);
    expect(held).toMatchObject({ status: "outcome_unknown", lineId: first?.lineId });
    const heldLines = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.heldLegalEntityId, seeded.sellerId));
    expect(heldLines.map((l) => l.id)).toEqual([first?.lineId]);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
    // Neither the staff move-back nor the settlement run may put the lot on a payout again.
    const rejoin = () =>
      repo.joinHeldLinesOfPayment({
        legalEntityId: seeded.sellerId,
        paymentId: first?.paymentId as string,
        payoutId: seeded.payoutId,
      });
    await expect(rejoin()).resolves.toEqual([]);
    await expect(repo.joinHeldLinesToPayout(seeded.sellerId, seeded.payoutId)).resolves.toBe(0);

    // The in-flight create completes after all: the transfer exists for a lot that was held. It is
    // recorded, and the payout shows money paid beyond what it now owes rather than settling quietly.
    release();
    stripe.gate = null;
    await inFlight;
    const recorded = (await rowsOf(seeded.payoutId)).find((r) => r.lineId === first?.lineId);
    expect(recorded?.status).toBe("created");
    const after = await payoutOf(seeded.payoutId);
    expect(after?.status).not.toBe("scheduled");
    expect(after?.failureReason ?? "").not.toContain("by hand");
    await expect(rejoin()).resolves.toEqual([]);
  });

  it("raises a transfer that turns up for a line recorded as refused, and completes the payout", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "refuse";
    const { service, confirmation, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("failed");
    const [refused] = await rowsOf(seeded.payoutId);

    // Stripe made it after all.
    const outcome = await confirmation.recordTransferCreated({
      stripeTransferId: `tr_late_${run}_a`,
      disbursementId: refused?.id ?? null,
      amountMinor: 9_500,
      occurredAt: new Date(),
    });

    expect(outcome).toMatchObject({ known: true, late: { conflict: false } });
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("created");
    // Every transfer is now created and confirmed, so the payout is paid.
    expect((await payoutOf(seeded.payoutId))?.status).toBe("paid");
    expect(alerts.lateTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: seeded.payoutId, conflict: false, currency: "GBP" }),
    );
  });

  it("records a late transfer as a conflict, without throwing, when another transfer is live for the line", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    let refuse = true;
    stripe.behave = () => (refuse ? "refuse" : "ok");
    const { service, confirmation, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    refuse = false;
    await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: "95.00",
    });
    await service.execute(seeded.payoutId);
    const [first] = await rowsOf(seeded.payoutId);
    expect(first).toMatchObject({ attempt: 1, status: "failed" });

    const outcome = await confirmation.recordTransferCreated({
      stripeTransferId: `tr_late_${run}_b`,
      disbursementId: first?.id ?? null,
      amountMinor: 9_500,
      occurredAt: new Date(),
    });

    expect(outcome).toMatchObject({ known: true, late: { conflict: true } });
    // The late transfer is not recorded against the payout; finance is told.
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("failed");
    expect(alerts.lateTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ conflict: true, stripeTransferId: `tr_late_${run}_b` }),
    );
  });

  it("sends the approved extra payment once, and retries it alone when the platform balance is short", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    await fixtures.addApprovedAdjustment(seeded, 50);
    stripe.behave = (params) => (params.metadata.transferKind === "extra" ? "balance_short" : "ok");
    const { service, events } = buildSendService(db, stripe);
    const press = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: false,
      expectedNetAmount: "145.00",
    });
    expect(press).toMatchObject({ ok: true, transfers: 1, extraMinor: 5_000 });

    const first = await service.execute(seeded.payoutId);

    expect(first).toMatchObject({ state: "settled", payout: { status: "failed" } });
    expect((first as { message: string }).message).toBe(
      "£95.00 of £145.00 sent · 1 transfer refused",
    );
    const failed = (await rowsOf(seeded.payoutId)).find((r) => r.lineId === null);
    expect(failed).toMatchObject({ status: "failed", amountMinor: 5_000 });
    expect(failed?.failureReason).toContain("balance_insufficient");
    expect(events.find((e) => e.eventType === "payout.disbursement_failed")?.payload).toMatchObject(
      { balanceInsufficient: true },
    );

    stripe.behave = () => "ok";
    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: "145.00",
    });
    expect(retry).toMatchObject({ ok: true, transfers: 0, extraMinor: 5_000 });
    await service.execute(seeded.payoutId);

    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    const extras = stripe.transfers.filter((t) => t.metadata.transferKind === "extra");
    expect(extras).toHaveLength(1);
    // The extra payment is the one transfer with no source charge.
    expect(extras[0]?.source_transaction).toBeUndefined();
    expect(stripe.transfers.filter((t) => t.metadata.transferKind === "line")).toHaveLength(1);
  });
});

/**
 * Finishing a send that stopped. The sweep queues a payout nothing has touched again, once, through
 * the outbox; the reconcile asks Stripe again about transfers nobody answered and never gives up on
 * one; neither creates a transfer, the send the worker runs does.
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
  /** Makes everything that happened to the payout's send `hours` ago (fractions allowed). */
  const ageSend = async (payoutId: string, hours: number) => {
    await db.execute(
      sql`UPDATE payout SET send_requested_at = now() - ${hours} * interval '1 hour',
                 send_requeued_at = CASE WHEN send_requeued_at IS NULL THEN NULL ELSE now() - ${hours} * interval '1 hour' END
           WHERE id = ${payoutId}::uuid`,
    );
    await db.execute(
      sql`UPDATE payout_disbursement SET created_at = now() - ${hours} * interval '1 hour', updated_at = now() - ${hours} * interval '1 hour' WHERE payout_id = ${payoutId}::uuid`,
    );
  };

  it("queues a payout whose send died through the outbox, again after longer waits, and leaves one touched a moment ago", async () => {
    const fresh = await fixtures.payoutWithSales(1);
    const stale = await fixtures.payoutWithSales(2);
    const stripe = new FakeStripe();
    for (const sale of [...fresh.sales, ...stale.sales]) {
      stripe.charges.set(sale.chargeId, { amount: 10_000, refunded: 0 });
    }
    const { service, recovery, events, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: fresh.payoutId, actorUserId: userId, retry: false });
    await service.request({ payoutId: stale.payoutId, actorUserId: userId, retry: false });
    // Both pressed and neither sent: the job died. Only one has been waiting a while.
    await ageSend(stale.payoutId, 1);
    events.length = 0;

    const summary = await recovery.sweep();

    expect(summary.failed).toBe(0);
    // The sweep sends nothing: it writes the event the worker's send runs from.
    expect(stripe.transfers).toHaveLength(0);
    const queued = events.filter((e) => e.eventType === "payout.send_requested");
    expect(queued.map((e) => e.aggregateId)).toContain(stale.payoutId);
    expect(queued.map((e) => e.aggregateId)).not.toContain(fresh.payoutId);

    // Stalls again soon after: it is raised, but the wait before the next requeue has doubled.
    events.length = 0;
    await ageSend(stale.payoutId, 0.4);
    await recovery.sweep();
    expect(events.filter((e) => e.aggregateId === stale.payoutId)).toHaveLength(0);
    expect(alerts.stalled).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: stale.payoutId, currency: "GBP", amountMinor: 19_000 }),
    );
    // After the longer wait it is queued again, with no end.
    await ageSend(stale.payoutId, 2);
    await recovery.sweep();
    expect(events.filter((e) => e.aggregateId === stale.payoutId)).toHaveLength(1);
    const [counted] = await db.select().from(payout).where(eq(payout.id, stale.payoutId));
    expect(counted?.sendRequeueCount).toBe(2);
    // Its failure reason is never used for the note.
    expect(counted?.failureReason).toBeNull();

    // The worker's send, run from the event, finishes it.
    await service.execute(stale.payoutId);
    expect((await payoutOf(stale.payoutId))?.status).toBe("in_transit");
  });

  it("records a transfer Stripe made but never answered for, and queues the send to go on", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    let lost = false;
    stripe.behave = () => {
      if (lost) return "ok";
      lost = true;
      return "lose_response";
    };
    const { service, recovery, events } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");
    events.length = 0;

    const summary = await recovery.reconcile();

    expect(summary.adopted).toBeGreaterThanOrEqual(1);
    expect(summary.failed).toBe(0);
    expect((await rowsOf(seeded.payoutId)).map((r) => r.status)).toEqual(["created", "created"]);
    expect(events.map((e) => e.eventType)).toContain("payout.send_requested");
    // The send the event starts settles it; the reconcile did not.
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    expect(stripe.transfers).toHaveLength(2);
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
      expect.objectContaining({
        payoutId: seeded.payoutId,
        amountMinor: 9_500,
        currency: "GBP",
        overdue: false,
      }),
    );
    expect((await rowsOf(seeded.payoutId))[0]?.status).toBe("outcome_unknown");
  });

  it("never gives up on a transfer unknown for a day: it raises it again and marks the payout, which stays sending", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service, recovery, alerts } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 30);

    await recovery.reconcile();
    await recovery.reconcile();
    // The sweep, the requeue and every later pass never undo the mark or touch the failure reason.
    await recovery.sweep();
    await recovery.reconcile();

    expect(alerts.outcomeUnknown).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: seeded.payoutId, overdue: true }),
    );
    const rows = await rowsOf(seeded.payoutId);
    // Still unknown, never "not sent": a person checks it with Stripe (a later action does that).
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "outcome_unknown", attempt: 1 });
    const [after] = await db.select().from(payout).where(eq(payout.id, seeded.payoutId));
    expect(after?.status).toBe("sending");
    expect(after?.sendNeedsAttentionAt).not.toBeNull();
    expect(after?.failureReason).toBeNull();
    expect(after?.sendRequeueCount).toBeGreaterThanOrEqual(1);
    // The send's clock is untouched by the note.
    expect(after?.sendRequestedAt).not.toBeNull();
  });

  it("retries a send that stopped before it wrote any transfer: the sweep queues it again, and staff can retry it", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service, recovery, events } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    // Stripe cannot be reached for the charge check: the send waits, writing nothing.
    const real = stripe.client.charges.retrieve;
    stripe.client.charges.retrieve = async () => {
      throw new (await import("stripe")).default.errors.StripeConnectionError({
        type: "api_error",
        message: "down",
      } as never);
    };
    await expect(service.execute(seeded.payoutId)).resolves.toMatchObject({
      state: "waiting",
      reason: "stripe_unreachable",
    });
    expect(await rowsOf(seeded.payoutId)).toHaveLength(0);
    await ageSend(seeded.payoutId, 1);
    events.length = 0;

    // The sweep goes on retrying it.
    await recovery.sweep();
    expect(events.filter((e) => e.aggregateId === seeded.payoutId)).toHaveLength(1);
    // The requeue counts as activity, so the send is stalled again only once that has aged too.
    await ageSend(seeded.payoutId, 1);

    // Staff may retry it too: it starts a new round and the send then goes through.
    stripe.client.charges.retrieve = real;
    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: "95.00",
    });
    expect(retry).toMatchObject({ ok: true, transfers: 1 });
    const [restarted] = await db.select().from(payout).where(eq(payout.id, seeded.payoutId));
    expect(restarted?.sendRequeueCount).toBe(0);
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
    expect(stripe.transfers).toHaveLength(1);
  });

  it("refuses a staff retry while a transfer waits on Stripe's answer", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("sending");

    const retry = await service.request({
      payoutId: seeded.payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: "95.00",
    });

    expect(retry).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(stripe.transfers).toHaveLength(0);
  });

  /** The payout as the staff list reads it: the same read the retry button is decided from. */
  const listed = async (payoutId: string, repo: { list: (f: never) => Promise<unknown[]> }) => {
    const rows = (await repo.list({ search: payoutId, limit: 5 } as never)) as Array<{
      id: string;
      sendNeedsAttentionAt?: Date | null;
      sendWaitingOnStripe?: boolean;
      sendStalled?: boolean;
      sendUnsentMinor?: number;
    }>;
    return rows.find((row) => row.id === payoutId);
  };
  const sendRequestedEvents = (events: RecordedEvent[], payoutId: string) =>
    events.filter((e) => e.aggregateId === payoutId && e.eventType === "payout.send_requested");
  /** Each sale pays the seller £95.00, so a payout of `sales` sales has that times its net. */
  const retryOf = (service: PayoutSendService, payoutId: string, sales = 1) =>
    service.request({
      payoutId,
      actorUserId: userId,
      retry: true,
      expectedNetAmount: `${95 * sales}.00`,
    });

  it("offers no retry for a payout the reconcile flagged (a transfer unknown for a day), and the server refuses it", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    stripe.behave = () => "drop_request";
    const { service, recovery, events, repo } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await service.execute(seeded.payoutId);
    await ageSend(seeded.payoutId, 30);
    // The real path to the flag: the reconcile finds the transfer unknown for over a day.
    await recovery.reconcile();
    await recovery.sweep();
    // Age the sweep's requeue so the payout is stalled as well: flagged still wins.
    await ageSend(seeded.payoutId, 30);
    events.length = 0;

    const row = await listed(seeded.payoutId, repo);
    // The two facts the staff list is decided from: the flagged payout is waiting on Stripe, so
    // it is not offered Retry, whatever else is true of it.
    expect(row?.sendNeedsAttentionAt).toBeInstanceOf(Date);
    expect(row?.sendWaitingOnStripe).toBe(true);
    expect(row?.sendStalled).toBe(true);
    const flagged = await repo.list({ needsAttention: true, search: seeded.payoutId });
    expect(flagged.map((p) => p.id)).toEqual([seeded.payoutId]);

    const retry = await retryOf(service, seeded.payoutId);

    expect(retry).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(retry.ok === false && retry.message).toContain("waiting on Stripe");
    const after = await payoutOf(seeded.payoutId);
    expect(after?.status).toBe("sending");
    expect(after?.sendNeedsAttentionAt).not.toBeNull();
    expect(sendRequestedEvents(events, seeded.payoutId)).toHaveLength(0);
    const rows = await rowsOf(seeded.payoutId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "outcome_unknown" });
    expect(stripe.transfers).toHaveLength(0);
  });

  it("retries a stalled send with nothing waiting once: re-queues it, clears the backoff and flag, and never re-sends a paid line", async () => {
    const seeded = await fixtures.payoutWithSales(2);
    const stripe = stripeFor(seeded);
    const { service, events, repo } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    // The job ran out of time after the first line: line 1 has its transfer, line 2 has nothing
    // written, and the payout is still sending.
    // A slow Stripe against a short budget: the budget is up by the time line 1 is answered.
    stripe.delayMs = 3_500;
    const stopped = await service.execute(seeded.payoutId, { deadline: Date.now() + 3_000 });
    stripe.delayMs = 0;
    expect(stopped).toMatchObject({ state: "waiting", reason: "time_budget" });
    expect(stripe.transfers).toHaveLength(1);
    const [kept] = await rowsOf(seeded.payoutId);
    expect(kept?.status).toBe("created");
    // The sweep has queued it a few times and a transfer was flagged long ago; nothing has touched
    // the send for an hour.
    await db.execute(
      sql`UPDATE payout SET send_requeue_count = 3,
                 send_needs_attention_at = now() - interval '2 hours'
           WHERE id = ${seeded.payoutId}::uuid`,
    );
    await ageSend(seeded.payoutId, 1);
    await db.execute(
      sql`UPDATE payout SET send_requeued_at = now() - interval '1 hour' WHERE id = ${seeded.payoutId}::uuid`,
    );
    events.length = 0;

    const row = await listed(seeded.payoutId, repo);
    expect(row).toMatchObject({ sendWaitingOnStripe: false, sendStalled: true });
    // What a retry would send: the net, less the line that already has a transfer.
    expect(row?.sendUnsentMinor).toBe(19_000 - Number(kept?.amountMinor));
    expect(row?.sendUnsentMinor).toBe(9_500);

    const retry = await retryOf(service, seeded.payoutId, 2);

    expect(retry).toMatchObject({ ok: true, transfers: 1 });
    const after = await payoutOf(seeded.payoutId);
    expect(after?.status).toBe("sending");
    expect(after?.sendNeedsAttentionAt).toBeNull();
    expect(after?.sendRequeueCount).toBe(0);
    expect(after?.sendRequeuedAt).toBeNull();
    expect(sendRequestedEvents(events, seeded.payoutId)).toHaveLength(1);

    // The send that follows pays only the missing line, however often it runs.
    await service.execute(seeded.payoutId);
    await service.execute(seeded.payoutId);
    expect(stripe.transfers).toHaveLength(2);
    const keptKey = kept?.idempotencyKey as string;
    expect(stripe.creates.filter((c) => c.key === keptKey)).toHaveLength(1);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
  });

  it("refuses a retry right after the sweep queued the send again, while the worker is still planning", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const { service, events, repo } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    await ageSend(seeded.payoutId, 1);
    // The sweep queues it again: the requeue is activity, so the send is no longer stalled.
    await new DrizzlePayoutSendRepository(db).markSendRequeued(seeded.payoutId);
    expect((await payoutOf(seeded.payoutId))?.sendRequeueCount).toBe(1);
    let release: () => void = () => {};
    stripe.planGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    events.length = 0;

    // The worker picks it up and is planning; nothing is written yet.
    const working = service.execute(seeded.payoutId);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await rowsOf(seeded.payoutId)).toHaveLength(0);

    expect(await listed(seeded.payoutId, repo)).toMatchObject({ sendStalled: false });
    const refused = await retryOf(service, seeded.payoutId);
    expect(refused).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(refused.ok === false && refused.message).toContain("still being sent");
    expect(sendRequestedEvents(events, seeded.payoutId)).toHaveLength(0);
    expect((await payoutOf(seeded.payoutId))?.sendRequeueCount).toBe(1);

    release();
    await working;
    expect(stripe.transfers).toHaveLength(1);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
  });

  it("refuses a retry while a worker is mid-send, and sends nothing twice when it finishes", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    let release: () => void = () => {};
    stripe.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { service, events } = buildSendService(db, stripe);
    await service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    events.length = 0;

    // A fresh send nobody has touched for a moment is not stalled, so a retry is refused.
    const early = await retryOf(service, seeded.payoutId);
    expect(early).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(early.ok === false && early.message).toContain("still being sent");

    const working = service.execute(seeded.payoutId);
    for (let i = 0; i < 100 && (await rowsOf(seeded.payoutId)).length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(await rowsOf(seeded.payoutId)).toHaveLength(1);
    // Even when it looks old, a transfer written and not yet answered is waiting on Stripe.
    await ageSend(seeded.payoutId, 1);

    const mid = await retryOf(service, seeded.payoutId);
    expect(mid).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(mid.ok === false && mid.message).toContain("waiting on Stripe");
    expect(sendRequestedEvents(events, seeded.payoutId)).toHaveLength(0);

    release();
    await working;
    expect(stripe.transfers).toHaveLength(1);
    expect((await payoutOf(seeded.payoutId))?.status).toBe("in_transit");
  });

  it("accepts one of two simultaneous retries of a stalled send, and refuses the other", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = stripeFor(seeded);
    const first = buildSendService(db, stripe);
    const second = buildSendService(db, stripe);
    await first.service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    // The press queued a send nobody has run: nothing written, untouched for an hour.
    await ageSend(seeded.payoutId, 1);
    first.events.length = 0;

    const [a, b] = await Promise.all([
      retryOf(first.service, seeded.payoutId),
      retryOf(second.service, seeded.payoutId),
    ]);

    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const refused = [a, b].find((r) => !r.ok);
    expect(refused).toMatchObject({ ok: false, reason: "guard_refused" });
    expect(sendRequestedEvents([...first.events, ...second.events], seeded.payoutId)).toHaveLength(
      1,
    );
    await first.service.execute(seeded.payoutId);
    expect(stripe.transfers).toHaveLength(1);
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

/**
 * What the worker may do. The send runs in the worker, so its writes (adding a transfer, recording
 * Stripe's answer, holding a lot, settling the payout, queuing the send again) are run as the
 * worker's database role, against real rows, to prove each of them is granted.
 */
describe.skipIf(!HAS_DB)("The send run as the worker's database role (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const run = randomUUID().slice(0, 8);
  const userId = `payout-worker-${run}`;
  const fixtures = new PayoutSendFixtures(db, userId, run);

  beforeAll(async () => {
    await fixtures.closeStrays();
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Payout Worker", email: `${userId}@integration.test` },
    ]);
  });

  afterEach(async () => {
    await fixtures.quiet();
  });

  afterAll(async () => {
    await fixtures.cleanup();
    await deleteIdentityUserFixtures(db, [userId]);
  });

  const workerEventsFor = async (payoutId: string) =>
    (
      await db.execute(
        sql`SELECT event_type FROM domain_events WHERE aggregate_id = ${payoutId} AND producer = 'apps/worker' ORDER BY id`,
      )
    ).rows.map((row) => String((row as { event_type: string }).event_type));

  it("is a connection that really runs as worker_app", async () => {
    const who = await roleDb("worker_app").execute(sql`select current_user as name`);
    expect((who.rows[0] as { name: string }).name).toBe("worker_app");
  });

  it("reads, sends, holds a lot, settles and queues again, with real events, as worker_app", async () => {
    const seeded = await fixtures.payoutWithSales(3);
    const stripe = new FakeStripe();
    for (const sale of seeded.sales)
      stripe.charges.set(sale.chargeId, { amount: 10_000, refunded: 0 });
    // Pressed by the API; sent by the worker.
    const api = buildSendService(db, stripe);
    await api.service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const [held] = [...seeded.sales].sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
    await fixtures.openRefundOn(held as never);

    const worker = buildSendService(db, stripe, { asRole: "worker_app" });
    const done = await worker.service.execute(seeded.payoutId);

    expect(done).toMatchObject({ state: "settled", payout: { status: "in_transit" } });
    expect(stripe.transfers).toHaveLength(2);
    const heldLines = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.heldLegalEntityId, seeded.sellerId));
    expect(heldLines.map((l) => l.id)).toEqual([held?.lineId]);
    // Every event the send wrote is in domain_event, written by the worker's role through the real
    // publisher with its contract enforced.
    const written = await workerEventsFor(seeded.payoutId);
    expect(written).toEqual(
      expect.arrayContaining([
        "payout.line_deferred",
        "payout.disbursement_created",
        "payout.transfer_initiated",
      ]),
    );

    // The same role queues a stalled send again, raises it with the real recorder, and looks at
    // what is unresolved.
    const second = await fixtures.payoutWithSales(1);
    stripe.charges.set(second.sales[0]?.chargeId as string, { amount: 10_000, refunded: 0 });
    await api.service.request({ payoutId: second.payoutId, actorUserId: userId, retry: false });
    await db.execute(
      sql`UPDATE payout SET send_requested_at = now() - interval '1 hour', send_requeue_count = 1 WHERE id = ${second.payoutId}::uuid`,
    );
    const swept = await worker.recovery.sweep();
    expect(swept.failed).toBe(0);
    expect(swept.requeued).toBeGreaterThanOrEqual(1);
    expect(swept.alerted).toBeGreaterThanOrEqual(1);
    expect(await workerEventsFor(second.payoutId)).toContain("payout.send_requested");
    const reconciled = await worker.recovery.reconcile();
    expect(reconciled.failed).toBe(0);
    // The alert is a finance task: an unapplied-money event the worker wrote.
    const tasks = await db.execute(
      sql`SELECT count(*)::int AS n FROM domain_events WHERE event_type = 'payment.unapplied_money_received' AND producer = 'apps/worker' AND payload->>'reason' = 'payout_send_stalled'`,
    );
    expect((tasks.rows[0] as { n: number }).n).toBeGreaterThanOrEqual(1);
  });

  it("records a late transfer and raises it, and records an unknown outcome and raises it, as worker_app", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = new FakeStripe();
    stripe.charges.set(seeded.sales[0]?.chargeId as string, { amount: 10_000, refunded: 0 });
    stripe.behave = () => "refuse";
    const api = buildSendService(db, stripe);
    await api.service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const worker = buildSendService(db, stripe, { asRole: "worker_app" });
    await worker.service.execute(seeded.payoutId);
    const [refused] = await db
      .select()
      .from(payoutDisbursement)
      .where(eq(payoutDisbursement.payoutId, seeded.payoutId));

    const late = await worker.confirmation.recordTransferCreated({
      stripeTransferId: `tr_late_${run}_w`,
      disbursementId: refused?.id ?? null,
      amountMinor: 9_500,
      occurredAt: new Date(),
    });
    expect(late).toMatchObject({ known: true });

    await worker.realAlerts.outcomeUnknown({
      payoutId: seeded.payoutId,
      disbursementId: refused?.id as string,
      amountMinor: 9_500,
      currency: "GBP",
      since: new Date(),
      overdue: true,
    });
    const reasons = await db.execute(
      sql`SELECT payload->>'reason' AS reason FROM domain_events WHERE event_type = 'payment.unapplied_money_received' AND producer = 'apps/worker' AND payload->>'reason' IN ('payout_late_transfer', 'payout_outcome_unknown')`,
    );
    const seen = reasons.rows.map((row) => (row as { reason: string }).reason);
    expect(seen).toEqual(
      expect.arrayContaining(["payout_late_transfer", "payout_outcome_unknown"]),
    );
  });

  it("merges a held line into the one the seller already holds, which deletes a payout line, as worker_app", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const sale = seeded.sales[0];
    // A refund line on the payout for the lot, and one already held for the seller for the same lot.
    await db.insert(payoutLine).values({
      payoutId: seeded.payoutId,
      paymentId: sale?.paymentId as string,
      amount: "-10.00",
      kind: "refund",
    });
    await db.insert(payoutLine).values({
      payoutId: null,
      paymentId: sale?.paymentId as string,
      amount: "-5.00",
      kind: "refund",
      heldAt: new Date(),
      heldReason: "earlier",
      heldCause: "refund",
      heldLegalEntityId: seeded.sellerId,
    });
    const before = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.paymentId, sale?.paymentId as string));
    expect(before).toHaveLength(3);

    const worker = buildSendService(db, new FakeStripe(), { asRole: "worker_app" });
    const moved = await worker.runner.runInTransaction((tx) =>
      new DrizzlePayoutRepository(tx).holdLinesOfPayment({
        payoutId: seeded.payoutId,
        paymentId: sale?.paymentId as string,
        legalEntityId: seeded.sellerId,
        cause: "refund",
        reason: "A buyer refund is in progress on this lot",
      }),
    );

    expect(moved).toHaveLength(2);
    const after = await db
      .select()
      .from(payoutLine)
      .where(eq(payoutLine.paymentId, sale?.paymentId as string));
    // The refund line that was on the payout was added into the held one and removed.
    expect(after).toHaveLength(2);
    expect(after.every((line) => line.payoutId === null)).toBe(true);
  });

  it("resumes a transfer nobody answered, and re-checks its lot, as worker_app", async () => {
    const seeded = await fixtures.payoutWithSales(1);
    const stripe = new FakeStripe();
    stripe.charges.set(seeded.sales[0]?.chargeId as string, { amount: 10_000, refunded: 0 });
    const api = buildSendService(db, stripe);
    await api.service.request({ payoutId: seeded.payoutId, actorUserId: userId, retry: false });
    const sale = seeded.sales[0];
    await db.insert(payoutDisbursement).values({
      payoutId: seeded.payoutId,
      method: "stripe",
      status: "pending",
      lineId: sale?.lineId,
      amountMinor: 9_500,
      attempt: 1,
      idempotencyKey: `payout:${seeded.payoutId}:line:${sale?.lineId}:9500:1`,
      sourceChargeId: sale?.chargeId,
    });
    await db.execute(
      sql`UPDATE payout_disbursement SET created_at = now() - interval '20 minutes' WHERE payout_id = ${seeded.payoutId}::uuid`,
    );
    await fixtures.openRefundOn(sale as never);

    const worker = buildSendService(db, stripe, { asRole: "worker_app" });
    await worker.service.resumePending(
      (
        await db
          .select()
          .from(payoutDisbursement)
          .where(eq(payoutDisbursement.payoutId, seeded.payoutId))
      )[0]?.id as string,
      new Date(),
    );

    expect(stripe.creates).toHaveLength(0);
    const [row] = await db
      .select()
      .from(payoutDisbursement)
      .where(eq(payoutDisbursement.payoutId, seeded.payoutId));
    expect(row?.status).toBe("outcome_unknown");
  });
});
