import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { marketingConsentRecord, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MarketingConsentAction } from "../interfaces/marketing-consent-record.repository.js";
import { DrizzleMarketingConsentRecordRepository } from "./drizzle-marketing-consent-record.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const CHOSEN = new Date(Date.UTC(2026, 11, 1, 10, 0));

describe.skipIf(!HAS_DB)("marketing consent record repository (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repository = new DrizzleMarketingConsentRecordRepository(db);
  const subjects: string[] = [];

  const newSubject = async () => {
    const id = `consent-record-${randomUUID()}`;
    await db.insert(user).values({
      id,
      name: "Consent Record Test",
      email: `${id}@example.test`,
      emailVerified: true,
      createdAt: CHOSEN,
      updatedAt: CHOSEN,
    });
    subjects.push(id);
    return id;
  };
  const input = (
    subjectId: string,
    action: MarketingConsentAction,
    fbp: string | null = "fb.1.1.2",
  ) => ({
    subjectId,
    action,
    consentVersion: 1,
    consentChosenAt: CHOSEN,
    marketingOffered: true,
    fbp,
    fbc: null,
  });
  const payment = () => ({ kind: "payment" as const, id: `pay-${randomUUID()}` });

  beforeAll(() => {
    expect(HAS_DB).toBe(true);
  });

  afterAll(async () => {
    if (subjects.length === 0) return;
    await db.delete(user).where(inArray(user.id, subjects));
  });

  it("has no record until one is written", async () => {
    expect(await repository.findByAction(payment())).toBeNull();
  });

  it("finds a record with its row locked, and nothing for an unknown action", async () => {
    const subjectId = await newSubject();
    const action = payment();
    expect(await repository.findByActionForUpdate(action)).toBeNull();
    await repository.upsert(input(subjectId, action));
    const found = await db.transaction((tx) =>
      new DrizzleMarketingConsentRecordRepository(tx).findByActionForUpdate(action),
    );
    expect(found).toMatchObject({ subjectId, action, revokedAt: null });
  });

  it("writes and finds the choice for an action", async () => {
    const subjectId = await newSubject();
    const action = payment();
    const written = await repository.upsert(input(subjectId, action));
    const found = await repository.findByAction(action);
    expect(found).toEqual(written);
    expect(found).toMatchObject({
      subjectId,
      action,
      consentVersion: 1,
      consentChosenAt: CHOSEN,
      marketingOffered: true,
      fbp: "fb.1.1.2",
      fbc: null,
      revokedAt: null,
      revokedReason: null,
      usedAt: null,
    });
  });

  it("keeps one row per action: a restart replaces the record and clears revoked, keeping used", async () => {
    const subjectId = await newSubject();
    const action = payment();
    const first = await repository.upsert(input(subjectId, action));
    await repository.markUsed(action);
    await repository.revokeForAction(action, "denied_on_restart");
    const second = await repository.upsert(input(subjectId, action, "fb.1.9.9"));
    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({
      fbp: "fb.1.9.9",
      revokedAt: null,
      revokedReason: null,
    });
    expect(second.usedAt).toBeInstanceOf(Date);
    expect(second.capturedAt.getTime()).toBeGreaterThanOrEqual(first.capturedAt.getTime());
    const rows = await db
      .select()
      .from(marketingConsentRecord)
      .where(eq(marketingConsentRecord.actionId, action.id));
    expect(rows).toHaveLength(1);
  });

  it("is safe to run concurrently for one action", async () => {
    const subjectId = await newSubject();
    const action = payment();
    await Promise.all(Array.from({ length: 8 }, () => repository.upsert(input(subjectId, action))));
    const rows = await db
      .select()
      .from(marketingConsentRecord)
      .where(eq(marketingConsentRecord.actionId, action.id));
    expect(rows).toHaveLength(1);
  });

  it("keeps a withdrawal when the same action restarts with an older choice, and reopens it for a newer one", async () => {
    const subjectId = await newSubject();
    const action = payment();
    await repository.upsert(input(subjectId, action));
    await repository.revokeAllFor(subjectId, "withdrawn", new Date());

    const older = await repository.upsert({
      ...input(subjectId, action, "fb.1.5.5"),
      consentChosenAt: new Date(CHOSEN.getTime() - 60_000),
    });
    expect(older).toMatchObject({ revokedReason: "withdrawn", fbp: "fb.1.1.2" });
    expect(older.revokedAt).toBeInstanceOf(Date);

    const newer = await repository.upsert({
      ...input(subjectId, action, "fb.1.6.6"),
      consentChosenAt: new Date(Date.now() + 60_000),
    });
    expect(newer).toMatchObject({ revokedAt: null, revokedReason: null, fbp: "fb.1.6.6" });
  });

  it("replaces a denied_on_restart record with a later yes", async () => {
    const subjectId = await newSubject();
    const action = payment();
    await repository.upsert(input(subjectId, action));
    await repository.revokeForAction(action, "denied_on_restart");
    const again = await repository.upsert(input(subjectId, action, "fb.1.7.7"));
    expect(again).toMatchObject({ revokedAt: null, revokedReason: null, fbp: "fb.1.7.7" });
  });

  it("revokes one action's record once, with the reason", async () => {
    const subjectId = await newSubject();
    const action = payment();
    await repository.upsert(input(subjectId, action));
    expect(await repository.revokeForAction(action, "denied_on_restart")).toBe(true);
    expect(await repository.revokeForAction(action, "withdrawn")).toBe(false);
    expect(await repository.findByAction(action)).toMatchObject({
      revokedReason: "denied_on_restart",
    });
  });

  it("revokes every open record of one person and no one else's", async () => {
    const subjectId = await newSubject();
    const other = await newSubject();
    const open = payment();
    const alreadyRevoked = { kind: "kyc_session" as const, id: `kyc-${randomUUID()}` };
    const othersAction = payment();
    await repository.upsert(input(subjectId, open));
    await repository.upsert(input(subjectId, alreadyRevoked));
    await repository.revokeForAction(alreadyRevoked, "denied_on_restart");
    await repository.upsert(input(other, othersAction));

    expect(await repository.revokeAllFor(subjectId, "withdrawn", new Date())).toBe(1);
    expect(await repository.revokeAllFor(subjectId, "withdrawn", new Date())).toBe(0);
    expect(await repository.findByAction(open)).toMatchObject({ revokedReason: "withdrawn" });
    expect(await repository.findByAction(alreadyRevoked)).toMatchObject({
      revokedReason: "denied_on_restart",
    });
    expect(await repository.findByAction(othersAction)).toMatchObject({ revokedAt: null });
  });

  it("revokes only choices made before the given time and stamps the revocation with it", async () => {
    const subjectId = await newSubject();
    const older = payment();
    const newer = payment();
    const before = new Date(CHOSEN.getTime() + 60_000);
    await repository.upsert(input(subjectId, older));
    await repository.upsert({
      ...input(subjectId, newer),
      consentChosenAt: new Date(CHOSEN.getTime() + 120_000),
    });

    expect(await repository.revokeAllFor(subjectId, "withdrawn", before)).toBe(1);
    const revoked = await repository.findByAction(older);
    expect(revoked).toMatchObject({ revokedReason: "withdrawn" });
    expect(revoked?.revokedAt?.getTime()).toBe(before.getTime());
    expect(await repository.findByAction(newer)).toMatchObject({ revokedAt: null });

    // A restart whose choice is later than the revocation time is accepted again.
    const again = await repository.upsert({
      ...input(subjectId, older, "fb.1.8.8"),
      consentChosenAt: new Date(before.getTime() + 1_000),
    });
    expect(again).toMatchObject({ revokedAt: null, revokedReason: null, fbp: "fb.1.8.8" });
  });

  it("marks a record used once, and not after it is revoked", async () => {
    const subjectId = await newSubject();
    const action = payment();
    const revoked = payment();
    await repository.upsert(input(subjectId, action));
    await repository.upsert(input(subjectId, revoked));
    await repository.revokeForAction(revoked, "withdrawn");

    expect(await repository.markUsed(action)).toBe(true);
    expect(await repository.markUsed(action)).toBe(false);
    expect((await repository.findByAction(action))?.usedAt).toBeInstanceOf(Date);
    expect(await repository.markUsed(revoked)).toBe(false);
    expect(await repository.markUsed(payment())).toBe(false);
  });

  it("is removed with the user", async () => {
    const subjectId = await newSubject();
    const action = payment();
    await repository.upsert(input(subjectId, action));
    await db.delete(user).where(eq(user.id, subjectId));
    expect(await repository.findByAction(action)).toBeNull();
  });
});
