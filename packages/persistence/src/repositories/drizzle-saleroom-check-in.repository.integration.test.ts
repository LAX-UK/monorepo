import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  domainEvent,
  legalEntity,
  sale,
  saleRegistration,
  user,
} from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CheckInBidLimitLockedError,
  RegistrationNotCheckInEligibleError,
} from "../interfaces/saleroom-check-in.repository.js";
import { DrizzleSaleroomCheckInRepository } from "./drizzle-saleroom-check-in.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleSaleroomCheckInRepository.checkInWithPaddle (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzleSaleroomCheckInRepository(db);
  const staff = `checkin-staff-${randomUUID()}`;
  const entityId = randomUUID();
  const saleId = randomUUID();
  const now = new Date();
  const hour = 3_600_000;
  const bidders = {
    fresh: `checkin-fresh-${randomUUID()}`,
    racingFresh: `checkin-racing-fresh-${randomUUID()}`,
    approved: `checkin-approved-${randomUUID()}`,
    pending: `checkin-pending-${randomUUID()}`,
    rejected: `checkin-rejected-${randomUUID()}`,
    withdrawn: `checkin-withdrawn-${randomUUID()}`,
    newRolledBack: `checkin-new-rolledback-${randomUUID()}`,
    pendingRolledBack: `checkin-pending-rolledback-${randomUUID()}`,
    automatic: `checkin-automatic-${randomUUID()}`,
    automaticLimited: `checkin-automatic-limited-${randomUUID()}`,
  };
  /** Approved the registration that the desk later checks in again. */
  const manager = `checkin-manager-${randomUUID()}`;
  const approvedOn = new Date(now.getTime() - 7 * 24 * hour);

  const registration = (userId: string) =>
    db
      .select()
      .from(saleRegistration)
      .where(and(eq(saleRegistration.saleId, saleId), eq(saleRegistration.userId, userId)))
      .then((rows) => rows[0]);

  const checkIn = (userId: string, extra: { bidLimit?: string | null } = {}) =>
    repo.checkInWithPaddle({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      decidedByUserId: staff,
      assignPaddle: true,
      requestedPaddleNumber: null,
      ...extra,
    });

  beforeAll(async () => {
    for (const id of [staff, manager, ...Object.values(bidders)]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(bidIdentityDirectory).values({
        subjectId: id,
        email: `${id}@integration.test`,
        name: id,
        emailVerified: true,
        identityCreatedAt: now,
      });
    }
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: "Check-in org",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: staff,
      status: "approved",
    });
    await db.insert(sale).values({
      id: saleId,
      title: "Check-in sale",
      startTime: new Date(now.getTime() - hour),
      endTime: new Date(now.getTime() + 24 * hour),
      createdByLegalEntityId: entityId,
    });
    await db.insert(saleRegistration).values([
      {
        saleId,
        userId: bidders.approved,
        buyerLegalEntityId: entityId,
        status: "approved",
        bidLimit: "1000.00",
        paddleNumber: 301,
        decidedAt: approvedOn,
        decidedByUserId: manager,
      },
      {
        saleId,
        userId: bidders.pendingRolledBack,
        buyerLegalEntityId: entityId,
        status: "pending",
      },
      {
        saleId,
        userId: bidders.pending,
        buyerLegalEntityId: entityId,
        status: "pending",
        bidLimit: "750.00",
      },
      {
        saleId,
        userId: bidders.rejected,
        buyerLegalEntityId: entityId,
        status: "rejected",
        rejectionReason: "Compliance concern",
        bidLimit: null,
        decidedAt: now,
        decidedByUserId: staff,
      },
      {
        saleId,
        userId: bidders.withdrawn,
        buyerLegalEntityId: entityId,
        status: "withdrawn",
      },
      {
        saleId,
        userId: bidders.automatic,
        buyerLegalEntityId: entityId,
        status: "approved",
        origin: "automatic",
        paddleNumber: 410,
      },
      {
        saleId,
        userId: bidders.automaticLimited,
        buyerLegalEntityId: entityId,
        status: "approved",
        origin: "automatic",
        bidLimit: "300.00",
        paddleNumber: 411,
      },
    ]);
  });

  afterAll(async () => {
    await db.delete(saleRegistration).where(eq(saleRegistration.saleId, saleId));
    await db.delete(sale).where(eq(sale.id, saleId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    const everyone = [staff, manager, ...Object.values(bidders)];
    await db.delete(domainEvent).where(eq(domainEvent.producer, `integration-${saleId}`));
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, everyone));
    await db.delete(user).where(inArray(user.id, everyone));
  });

  it("creates an approved registration, with the staff-set limit, for someone with none", async () => {
    const result = await checkIn(bidders.fresh, { bidLimit: "2500.00" });
    expect(result).toMatchObject({ previousStatus: null, bidLimit: "2500.00" });
    expect(await registration(bidders.fresh)).toMatchObject({
      status: "approved",
      bidLimit: "2500.00",
    });
  });

  it("never re-approves a rejected registration, and leaves the decision as it was", async () => {
    await expect(checkIn(bidders.rejected)).rejects.toBeInstanceOf(
      RegistrationNotCheckInEligibleError,
    );
    expect(await registration(bidders.rejected)).toMatchObject({
      status: "rejected",
      rejectionReason: "Compliance concern",
      checkedInAt: null,
    });
  });

  it("does not re-open a withdrawn registration", async () => {
    await expect(checkIn(bidders.withdrawn)).rejects.toBeInstanceOf(
      RegistrationNotCheckInEligibleError,
    );
    expect((await registration(bidders.withdrawn))?.status).toBe("withdrawn");
  });

  it("refuses a different limit on an approved registration and keeps the stored one", async () => {
    await expect(checkIn(bidders.approved, { bidLimit: "999999.00" })).rejects.toBeInstanceOf(
      CheckInBidLimitLockedError,
    );
    expect(await registration(bidders.approved)).toMatchObject({ bidLimit: "1000.00" });
  });

  it("takes the limit the desk sets on an automatic registration that has none, and reports it", async () => {
    const result = await checkIn(bidders.automatic, { bidLimit: "800.00" });
    expect(result).toMatchObject({
      previousStatus: "approved",
      previousPaddleNumber: 410,
      paddleNumber: 410,
      bidLimit: "800.00",
      limitSetAtDesk: { previousLimit: null, limit: "800.00" },
    });
    expect(await registration(bidders.automatic)).toMatchObject({
      bidLimit: "800.00",
      origin: "automatic",
      paddleNumber: 410,
    });
    expect((await registration(bidders.automatic))?.checkedInAt).not.toBeNull();
  });

  it("keeps today's rule for an automatic registration that already has a limit", async () => {
    await expect(checkIn(bidders.automaticLimited, { bidLimit: "900.00" })).rejects.toBeInstanceOf(
      CheckInBidLimitLockedError,
    );
    expect(await registration(bidders.automaticLimited)).toMatchObject({ bidLimit: "300.00" });
  });

  it("reports no desk limit when nothing was set on the registration", async () => {
    const result = await checkIn(bidders.approved);
    expect(result.limitSetAtDesk).toBeNull();
    expect(result.previousPaddleNumber).toBe(301);
  });

  it("checks an approved registration in again when the limit is unchanged or not sent", async () => {
    const same = await checkIn(bidders.approved, { bidLimit: "1000" });
    expect(same).toMatchObject({ previousStatus: "approved", bidLimit: "1000.00" });
    const omitted = await checkIn(bidders.approved);
    expect(omitted).toMatchObject({ previousStatus: "approved", bidLimit: "1000.00" });
  });

  it("keeps who approved a registration, and when, when it is checked in again", async () => {
    await checkIn(bidders.approved);
    const row = await registration(bidders.approved);
    expect(row?.decidedByUserId).toBe(manager);
    expect(row?.decidedAt?.getTime()).toBe(approvedOn.getTime());
    expect(row?.checkedInAt).not.toBeNull();
  });

  it("approves a pending registration and keeps the limit it was requested with", async () => {
    const result = await checkIn(bidders.pending);
    expect(result).toMatchObject({ previousStatus: "pending", bidLimit: "750.00" });
    expect(await registration(bidders.pending)).toMatchObject({
      status: "approved",
      bidLimit: "750.00",
      decidedByUserId: staff,
    });
  });

  it("does not let a concurrent decision be overwritten by a racing check-in", async () => {
    const racer = bidders.rejected;
    const results = await Promise.allSettled([checkIn(racer), checkIn(racer)]);
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect((await registration(racer))?.status).toBe("rejected");
  });

  it("tells two racing first check-ins apart, so only one is the creator", async () => {
    const racer = bidders.racingFresh;
    const results = await Promise.all([
      checkIn(racer, { bidLimit: "500.00" }),
      checkIn(racer, { bidLimit: "500.00" }),
    ]);
    const previous = results.map((r) => r.previousStatus).sort();
    expect(previous).toEqual(["approved", null]);
  });

  describe("what is recorded in the check-in transaction", () => {
    const recordEvent = (
      tx: Parameters<NonNullable<Parameters<typeof repo.checkInWithPaddle>[1]>>[0],
    ) =>
      tx.insert(domainEvent).values({
        aggregateType: "sale_registration",
        aggregateId: saleId,
        eventType: "sale_registration.decided",
        payload: { saleId },
        producer: `integration-${saleId}`,
        actorUserId: staff,
      });
    const eventsRecorded = () =>
      db
        .select()
        .from(domainEvent)
        .where(eq(domainEvent.producer, `integration-${saleId}`));

    it("commits the event together with the check-in", async () => {
      const before = (await eventsRecorded()).length;
      await repo.checkInWithPaddle(
        {
          saleId,
          userId: bidders.pending,
          buyerLegalEntityId: entityId,
          decidedByUserId: staff,
          assignPaddle: true,
          requestedPaddleNumber: null,
        },
        async (tx) => {
          await recordEvent(tx);
        },
      );
      expect((await eventsRecorded()).length).toBe(before + 1);
    });

    it("leaves a new registration absent, with no paddle, when recording the event fails", async () => {
      const before = (await eventsRecorded()).length;
      await expect(
        repo.checkInWithPaddle(
          {
            saleId,
            userId: bidders.newRolledBack,
            buyerLegalEntityId: entityId,
            decidedByUserId: staff,
            assignPaddle: true,
            requestedPaddleNumber: null,
            bidLimit: "500.00",
          },
          async (tx) => {
            await recordEvent(tx);
            throw new Error("outbox unavailable");
          },
        ),
      ).rejects.toThrow("outbox unavailable");
      expect(await registration(bidders.newRolledBack)).toBeUndefined();
      expect((await eventsRecorded()).length).toBe(before);
      const profile = await db
        .select()
        .from(bidUserProfile)
        .where(eq(bidUserProfile.userId, bidders.newRolledBack));
      expect(profile[0]?.preferredPaddleNumber ?? null).toBeNull();
    });

    it("leaves a pending registration pending, unpaddled and undecided, when recording the event fails", async () => {
      await expect(
        repo.checkInWithPaddle(
          {
            saleId,
            userId: bidders.pendingRolledBack,
            buyerLegalEntityId: entityId,
            decidedByUserId: staff,
            assignPaddle: true,
            requestedPaddleNumber: null,
          },
          async () => {
            throw new Error("outbox unavailable");
          },
        ),
      ).rejects.toThrow("outbox unavailable");
      expect(await registration(bidders.pendingRolledBack)).toMatchObject({
        status: "pending",
        paddleNumber: null,
        checkedInAt: null,
        decidedByUserId: null,
      });
      // A retry succeeds and then records the decision.
      const retry = await checkIn(bidders.pendingRolledBack);
      expect(retry.previousStatus).toBe("pending");
    });
  });
});
