import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  domainEvent,
  legalEntity,
  sale,
  saleroomEvent,
  saleroomSession,
  user,
} from "@auction/db/schema";
import { SALEROOM_SESSION_LEFT_OPEN_EVENT } from "@auction/domain";
import {
  DrizzleSaleroomSessionOpenSweepReader,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSaleroomSessionOpenSweepJob } from "../jobs/saleroom-session-open-sweep.js";
import { WorkerDomainEventPublisher } from "../lib/domain-event-publisher.js";
import { WorkerDomainEventSink } from "../lib/worker-domain-event-sink.js";
import { DomainEventSaleroomSessionOpenAlerts } from "./saleroom-session-open-alerts.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-07T12:00:00Z");
const NEXT_DAY = at("2026-12-08T12:00:00Z");
const PAST_END = at("2026-12-07T09:00:00Z");

/**
 * The left-open sweep against real rows, run as `worker_app`: finds the sessions the rule names,
 * leaves the others alone, and raises one alert per session per day however often it looks again.
 * Skipped where the roles are not set up.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "saleroom session open sweep as worker_app (integration)",
  { timeout: 60_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(ownerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const workerDb = createDb(workerUrl!);
    const log = pino({ level: "silent" });
    const run = randomUUID().slice(0, 8);
    const userId = `so-user-${run}`;
    const entityId = randomUUID();
    const saleIds: string[] = [];

    const sink = new WorkerDomainEventSink(
      new WorkerDomainEventPublisher({ publishValidateMode: "enforce" }),
      workerDb,
    );
    const reader = new DrizzleSaleroomSessionOpenSweepReader(workerDb);
    const alerts = new DomainEventSaleroomSessionOpenAlerts(
      new DrizzleTransactionRunner(workerDb),
      reader,
      sink,
    );
    const sweep = (now: Date) =>
      runSaleroomSessionOpenSweepJob({ reader, alerts, log, now: () => now });

    async function room(input: {
      status: "pending" | "live" | "paused" | "ended";
      saleEndTime: Date;
      lastEventAt: Date;
    }): Promise<string> {
      const saleId = randomUUID();
      saleIds.push(saleId);
      await owner.insert(sale).values({
        id: saleId,
        title: `Open sweep ${saleId.slice(0, 4)}`,
        deliveryMode: "hybrid",
        status: "active",
        startTime: at("2026-12-07T08:00:00Z"),
        endTime: input.saleEndTime,
        createdByLegalEntityId: entityId,
      });
      const [session] = await owner
        .insert(saleroomSession)
        .values({ saleId, status: input.status, startedAt: at("2026-12-07T07:00:00Z") })
        .returning({ id: saleroomSession.id });
      const sessionId = session?.id as string;
      await owner.insert(saleroomEvent).values({
        sessionId,
        kind: "hammer",
        occurredAt: input.lastEventAt,
      });
      return sessionId;
    }

    const alertsFor = (sessionId: string) =>
      owner
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.eventType, SALEROOM_SESSION_LEFT_OPEN_EVENT),
            eq(domainEvent.aggregateId, sessionId),
          ),
        );

    let live: string;
    let paused: string;
    let recent: string;
    let notDueYet: string;
    let ended: string;

    beforeAll(async () => {
      await owner.insert(user).values({
        id: userId,
        name: userId,
        email: `${userId}@integration.test`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await owner
        .insert(bidIdentityDirectory)
        .values({
          subjectId: userId,
          email: `${userId}@integration.test`,
          name: userId,
          identityCreatedAt: new Date(),
        })
        .onConflictDoNothing();
      await owner.insert(legalEntity).values({
        id: entityId,
        displayName: "Open sweep entity",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: userId,
        status: "approved",
      });
      live = await room({
        status: "live",
        saleEndTime: PAST_END,
        lastEventAt: at("2026-12-07T09:30:00Z"),
      });
      paused = await room({
        status: "paused",
        saleEndTime: PAST_END,
        lastEventAt: at("2026-12-07T07:30:00Z"),
      });
      // Something happened 30 minutes ago: the room is in use.
      recent = await room({
        status: "live",
        saleEndTime: PAST_END,
        lastEventAt: at("2026-12-07T11:30:00Z"),
      });
      // Quiet, but the sale is not due to end yet.
      notDueYet = await room({
        status: "live",
        saleEndTime: at("2026-12-07T18:00:00Z"),
        lastEventAt: at("2026-12-07T08:00:00Z"),
      });
      ended = await room({
        status: "ended",
        saleEndTime: PAST_END,
        lastEventAt: at("2026-12-07T08:00:00Z"),
      });
    });

    afterAll(async () => {
      const sessions = (
        await owner
          .select({ id: saleroomSession.id })
          .from(saleroomSession)
          .where(inArray(saleroomSession.saleId, saleIds))
      ).map((row) => row.id);
      await owner.delete(domainEvent).where(inArray(domainEvent.aggregateId, sessions));
      await owner.delete(sale).where(inArray(sale.id, saleIds));
      await owner.delete(legalEntity).where(eq(legalEntity.id, entityId));
      await owner.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, userId));
      await owner.delete(user).where(eq(user.id, userId));
      await closeDb(owner);
      await closeDb(workerDb);
    });

    it("alerts the live and paused sessions left open, and only those", async () => {
      const result = await sweep(NOW);
      expect(result.failed).toBe(0);
      expect(await alertsFor(live)).toHaveLength(1);
      expect(await alertsFor(paused)).toHaveLength(1);
      expect(await alertsFor(recent)).toHaveLength(0);
      expect(await alertsFor(notDueYet)).toHaveLength(0);
      expect(await alertsFor(ended)).toHaveLength(0);
    });

    it("raises the alert once a day, not on every sweep", async () => {
      await sweep(NOW);
      await sweep(new Date(NOW.getTime() + 15 * 60_000));
      await sweep(at("2026-12-07T23:45:00Z"));
      expect(await alertsFor(live)).toHaveLength(1);
      expect(await alertsFor(paused)).toHaveLength(1);
    });

    it("raises it again the next day while the session is still open", async () => {
      await sweep(NEXT_DAY);
      expect(await alertsFor(live)).toHaveLength(2);
      expect(await alertsFor(paused)).toHaveLength(2);
      await sweep(at("2026-12-08T13:00:00Z"));
      expect(await alertsFor(live)).toHaveLength(2);
    });

    it("never closes a session", async () => {
      const rows = await owner
        .select({ id: saleroomSession.id, status: saleroomSession.status })
        .from(saleroomSession)
        .where(inArray(saleroomSession.id, [live, paused]));
      expect(rows.map((r) => r.status).sort()).toEqual(["live", "paused"]);
    });
  },
);
