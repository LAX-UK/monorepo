import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidIdentityDirectory,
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
    approved: `checkin-approved-${randomUUID()}`,
    pending: `checkin-pending-${randomUUID()}`,
    rejected: `checkin-rejected-${randomUUID()}`,
    withdrawn: `checkin-withdrawn-${randomUUID()}`,
  };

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
    for (const id of [staff, ...Object.values(bidders)]) {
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
    ]);
  });

  afterAll(async () => {
    await db.delete(saleRegistration).where(eq(saleRegistration.saleId, saleId));
    await db.delete(sale).where(eq(sale.id, saleId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    const everyone = [staff, ...Object.values(bidders)];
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

  it("checks an approved registration in again when the limit is unchanged or not sent", async () => {
    const same = await checkIn(bidders.approved, { bidLimit: "1000" });
    expect(same).toMatchObject({ previousStatus: "approved", bidLimit: "1000.00" });
    const omitted = await checkIn(bidders.approved);
    expect(omitted).toMatchObject({ previousStatus: "approved", bidLimit: "1000.00" });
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
});
