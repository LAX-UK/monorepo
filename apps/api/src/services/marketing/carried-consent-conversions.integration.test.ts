import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { marketingEventOutbox } from "@auction/db/schema";
import {
  DrizzleMarketingConsentRecordRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import type { MarketingEvent } from "@auction/types";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { DrizzleMarketingEventOutboxRepository } from "../../infrastructure/drizzle-marketing-event-outbox.repository.js";
import { EventMarketingConsentGate } from "../../infrastructure/header-marketing-consent.gate.js";
import { createBaseLogger } from "../../lib/logger.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import type { MarketingConsentRequest } from "../interfaces/marketing-consent-recorder.js";
import { MarketingEventService } from "../marketing-event.service.js";
import { CarriedConsentConversions } from "./carried-consent-conversions.service.js";
import { MarketingConsentRecorder } from "./marketing-consent-recorder.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const CHOSEN = new Date(Date.now() - 60 * 60_000);

describe.skipIf(!HAS_DB)("carried consent: start, capture and withdraw (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
  const recordsIn = (tx: Database) => new DrizzleMarketingConsentRecordRepository(tx);
  const outbox = new DrizzleMarketingEventOutboxRepository(db);
  const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
  const events = new MarketingEventService(outbox, queue, new EventMarketingConsentGate(), log);
  const conversions = new CarriedConsentConversions(recordsIn, events, log);
  const recorder = new MarketingConsentRecorder(recordsIn(db), "send", log, {
    transactions: new DrizzleTransactionRunner(db),
    recordsIn,
    outbox,
  });
  const subjects: string[] = [];
  const eventIds: string[] = [];

  const granted: MarketingConsentRequest = {
    ownRequest: true,
    marketingGranted: true,
    meta: { version: 1, chosenAt: CHOSEN, marketingOffered: true },
    clickIds: { fbp: "fb.1.1.2" },
  };
  const newSubject = async () => {
    const id = `carried-${randomUUID()}`;
    await seedIdentityUserFixtures(db, [
      {
        id,
        name: "Carried Consent Test",
        email: `${id}@example.test`,
        createdAt: CHOSEN,
        updatedAt: CHOSEN,
      },
    ]);
    subjects.push(id);
    return id;
  };
  const facts = (paymentId: string) => ({
    paymentId,
    paymentGroupId: null,
    lotId: "lot-1",
    valueMinor: 12345,
    currency: "GBP",
  });
  const rowFor = async (paymentId: string) => {
    const eventId = `payment_captured_${paymentId}`;
    eventIds.push(eventId);
    const [row] = await db
      .select()
      .from(marketingEventOutbox)
      .where(eq(marketingEventOutbox.eventId, eventId));
    return row;
  };
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  afterAll(async () => {
    if (eventIds.length > 0) {
      await db.delete(marketingEventOutbox).where(inArray(marketingEventOutbox.eventId, eventIds));
    }
    if (subjects.length > 0) await deleteIdentityUserFixtures(db, subjects);
  });

  it("start payment with marketing on, then capture: an outbox row with carried consent, enqueued after the commit", async () => {
    const subject = await newSubject();
    const paymentId = `pay-${randomUUID()}`;
    await recorder.record({ kind: "payment", id: paymentId }, subject, granted);
    queue.enqueue.mockClear();

    const afterCommit = await db.transaction((tx) =>
      conversions.purchaseCaptured(facts(paymentId), tx),
    );

    const row = await rowFor(paymentId);
    expect(row?.state).toBe("pending");
    expect(row?.payload).toMatchObject({
      name: "Purchase",
      userIdOrAnon: { kind: "user", userId: subject },
      consent: { marketing: true, basis: "consent", source: "carried" },
      clickIds: { fbp: "fb.1.1.2" },
    });
    expect(queue.enqueue).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(queue.enqueue).toHaveBeenCalledOnce();

    // A repeat of the capture finds the row and stages nothing.
    await expect(
      db.transaction((tx) => conversions.purchaseCaptured(facts(paymentId), tx)),
    ).resolves.toBeNull();
  });

  it("withdrawal before the capture: no outbox row", async () => {
    const subject = await newSubject();
    const paymentId = `pay-${randomUUID()}`;
    await recorder.record({ kind: "payment", id: paymentId }, subject, granted);
    await recorder.revokeAllFor(subject, "withdrawn", new Date());

    await expect(
      db.transaction((tx) => conversions.purchaseCaptured(facts(paymentId), tx)),
    ).resolves.toBeNull();
    expect(await rowFor(paymentId)).toBeUndefined();
  });

  it("withdrawal after staging and before the send skips every unsent row of the person, from any browser", async () => {
    const subject = await newSubject();
    const first = `pay-${randomUUID()}`;
    const second = `pay-${randomUUID()}`;
    await recorder.record({ kind: "payment", id: first }, subject, granted);
    await recorder.record({ kind: "payment", id: second }, subject, {
      ...granted,
      meta: { version: 1, chosenAt: new Date(CHOSEN.getTime() + 1000), marketingOffered: true },
    });
    for (const id of [first, second]) {
      await db.transaction((tx) => conversions.purchaseCaptured(facts(id), tx));
    }

    await recorder.revokeAllFor(subject, "withdrawn", CHOSEN);

    expect((await rowFor(first))?.state).toBe("skipped");
    expect((await rowFor(second))?.state).toBe("skipped");
  });

  it("a withdrawal that arrives while the capture is open waits for it and then skips the row it staged", async () => {
    const subject = await newSubject();
    const paymentId = `pay-${randomUUID()}`;
    await recorder.record({ kind: "payment", id: paymentId }, subject, granted);

    let revoke: Promise<number> | undefined;
    let revokeDone = false;
    await db.transaction(async (tx) => {
      await conversions.purchaseCaptured(facts(paymentId), tx);
      revoke = recorder.revokeAllFor(subject, "withdrawn", new Date()).then((n) => {
        revokeDone = true;
        return n;
      });
      await sleep(400);
      // The capture holds the record's lock, so the withdrawal has not completed.
      expect(revokeDone).toBe(false);
    });
    await revoke;

    expect(revokeDone).toBe(true);
    expect((await rowFor(paymentId))?.state).toBe("skipped");
  });

  it("a failed statement inside the conversion leaves the caller's transaction usable", async () => {
    const subject = await newSubject();
    const paymentId = `pay-${randomUUID()}`;
    await recorder.record({ kind: "payment", id: paymentId }, subject, granted);
    const failing = new MarketingEventService(
      {
        append: async (_event: MarketingEvent, tx?: Database) => {
          await (tx ?? db).execute(sql`select 1 / 0`);
          return true;
        },
      } as never,
      queue,
      new EventMarketingConsentGate(),
      log,
    );
    const broken = new CarriedConsentConversions(recordsIn, failing, log);

    const result = await db.transaction(async (tx) => {
      const staged = await broken.purchaseCaptured(facts(paymentId), tx);
      // Without the savepoint this statement fails with "current transaction is aborted".
      await tx.execute(sql`select 1`);
      return staged;
    });

    expect(result).toBeNull();
    expect(await rowFor(paymentId)).toBeUndefined();
  });
});
