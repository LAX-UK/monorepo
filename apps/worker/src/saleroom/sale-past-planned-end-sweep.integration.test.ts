import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  domainEvent,
  legalEntity,
  lot,
  sale,
  saleroomSession,
  user,
} from "@auction/db/schema";
import { SALE_PAST_PLANNED_END_EVENT } from "@auction/domain";
import {
  DrizzleSalePastPlannedEndReader,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSalePastPlannedEndSweepJob } from "../jobs/sale-past-planned-end-sweep.js";
import { WorkerDomainEventPublisher } from "../lib/domain-event-publisher.js";
import { WorkerDomainEventSink } from "../lib/worker-domain-event-sink.js";
import { DomainEventSalePastPlannedEndAlerts } from "./sale-past-planned-end-alerts.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

const at = (iso: string) => new Date(iso);
const NOW = at("2026-12-07T12:00:00Z");
const PAST_END = at("2026-12-07T09:00:00Z");

/**
 * The past-planned-end sweep against real rows, run as `worker_app`: finds room sales past their
 * end with open lots and no running room, leaves the others alone, and alerts once per sale.
 * Skipped where the roles are not set up.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "sale past planned end sweep as worker_app (integration)",
  { timeout: 60_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(ownerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const workerDb = createDb(workerUrl!);
    const log = pino({ level: "silent" });
    const run = randomUUID().slice(0, 8);
    const userId = `pe-user-${run}`;
    const entityId = randomUUID();
    const saleIds: string[] = [];

    const sink = new WorkerDomainEventSink(
      new WorkerDomainEventPublisher({ publishValidateMode: "enforce" }),
      workerDb,
    );
    const reader = new DrizzleSalePastPlannedEndReader(workerDb);
    const alerts = new DomainEventSalePastPlannedEndAlerts(
      new DrizzleTransactionRunner(workerDb),
      reader,
      sink,
    );
    const sweep = (now: Date) =>
      runSalePastPlannedEndSweepJob({ reader, alerts, log, now: () => now });

    async function saleWith(input: {
      deliveryMode: "online" | "onsite" | "hybrid";
      saleStatus?: "active" | "ended";
      lotStatus: "active" | "ended" | "scheduled";
      session?: "pending" | "live";
      saleEndTime?: Date;
    }): Promise<string> {
      const saleId = randomUUID();
      saleIds.push(saleId);
      await owner.insert(sale).values({
        id: saleId,
        title: `Past end ${saleId.slice(0, 4)}`,
        deliveryMode: input.deliveryMode,
        status: input.saleStatus ?? "active",
        startTime: at("2026-12-07T06:00:00Z"),
        endTime: input.saleEndTime ?? PAST_END,
        createdByLegalEntityId: entityId,
      });
      await owner.insert(lot).values({
        id: randomUUID(),
        saleId,
        sellerLegalEntityId: entityId,
        title: "Lot",
        images: [],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: at("2026-12-07T06:00:00Z"),
        endTime: input.saleEndTime ?? PAST_END,
        status: input.lotStatus,
      });
      if (input.session) {
        await owner.insert(saleroomSession).values({ saleId, status: input.session });
      }
      return saleId;
    }

    const alertsFor = (saleId: string) =>
      owner
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.eventType, SALE_PAST_PLANNED_END_EVENT),
            eq(domainEvent.aggregateId, saleId),
          ),
        );

    let neverOpened: string;
    let pendingRoom: string;
    let liveRoom: string;
    let online: string;
    let allClosed: string;
    let notDueYet: string;
    let scheduledDue: string;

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
        displayName: "Past end entity",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: userId,
        status: "approved",
      });
      neverOpened = await saleWith({ deliveryMode: "onsite", lotStatus: "active" });
      pendingRoom = await saleWith({
        deliveryMode: "hybrid",
        lotStatus: "active",
        session: "pending",
      });
      // A running room is covered by the left-open alert.
      liveRoom = await saleWith({ deliveryMode: "hybrid", lotStatus: "active", session: "live" });
      online = await saleWith({ deliveryMode: "online", lotStatus: "active" });
      allClosed = await saleWith({ deliveryMode: "onsite", lotStatus: "ended" });
      notDueYet = await saleWith({
        deliveryMode: "onsite",
        lotStatus: "active",
        saleEndTime: at("2026-12-07T18:00:00Z"),
      });
      // A lot that should have started by now counts as open even if it was never activated.
      scheduledDue = await saleWith({ deliveryMode: "onsite", lotStatus: "scheduled" });
    });

    afterAll(async () => {
      await owner.delete(domainEvent).where(inArray(domainEvent.aggregateId, saleIds));
      await owner.delete(sale).where(inArray(sale.id, saleIds));
      await owner.delete(legalEntity).where(eq(legalEntity.id, entityId));
      await owner.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, userId));
      await owner.delete(user).where(eq(user.id, userId));
      await closeDb(owner);
      await closeDb(workerDb);
    });

    it("alerts the room sales past their end with open lots and no running room, and only those", async () => {
      const result = await sweep(NOW);
      expect(result.failed).toBe(0);
      expect(await alertsFor(neverOpened)).toHaveLength(1);
      expect(await alertsFor(pendingRoom)).toHaveLength(1);
      expect(await alertsFor(liveRoom)).toHaveLength(0);
      expect(await alertsFor(online)).toHaveLength(0);
      expect(await alertsFor(allClosed)).toHaveLength(0);
      expect(await alertsFor(notDueYet)).toHaveLength(0);
      expect(await alertsFor(scheduledDue)).toHaveLength(1);
    });

    it("raises the alert once per sale, however often or late the sweep looks again", async () => {
      await sweep(NOW);
      await sweep(new Date(NOW.getTime() + 15 * 60_000));
      await sweep(at("2026-12-09T12:00:00Z"));
      expect(await alertsFor(neverOpened)).toHaveLength(1);
      expect(await alertsFor(pendingRoom)).toHaveLength(1);
    });

    it("alerts again when the planned end moves, and once more only for that new end", async () => {
      await owner
        .update(sale)
        .set({ endTime: at("2026-12-07T10:00:00Z") })
        .where(eq(sale.id, neverOpened));
      await sweep(NOW);
      await sweep(new Date(NOW.getTime() + 15 * 60_000));
      expect(await alertsFor(neverOpened)).toHaveLength(2);
    });

    it("alerts a new overrun even when 100 or more older ones were already alerted", async () => {
      for (let i = 0; i < 101; i += 1) {
        await saleWith({
          deliveryMode: "onsite",
          lotStatus: "active",
          saleEndTime: at("2026-12-06T09:00:00Z"),
        });
      }
      // Alert every older overrun first, so the batch of 100 is full of sales already alerted.
      for (let i = 0; i < 5; i += 1) {
        if ((await sweep(NOW)).alerted === 0) break;
      }
      const fresh = await saleWith({
        deliveryMode: "hybrid",
        lotStatus: "active",
        saleEndTime: at("2026-12-07T11:00:00Z"),
      });
      const result = await sweep(NOW);
      expect(result.alerted).toBe(1);
      expect(await alertsFor(fresh)).toHaveLength(1);
    });

    it("never closes a lot or ends the sale", async () => {
      const [row] = await owner
        .select({ status: sale.status })
        .from(sale)
        .where(eq(sale.id, neverOpened));
      expect(row?.status).toBe("active");
      const lots = await owner
        .select({ status: lot.status })
        .from(lot)
        .where(eq(lot.saleId, neverOpened));
      expect(lots.map((l) => l.status)).toEqual(["active"]);
    });
  },
);
