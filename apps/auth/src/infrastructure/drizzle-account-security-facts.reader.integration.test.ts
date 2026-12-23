import { createIdentityDb } from "@auction/identity-db";
import { user } from "@auction/identity-db/schema";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AccountSecurityFactsService } from "../services/account-security-facts.service.js";
import { readAccountSecurityBaseFacts } from "./drizzle-account-security-facts.reader.js";

const DATABASE_URL = process.env.DATABASE_URL;

describe.skipIf(!DATABASE_URL)("drizzle account security facts reader", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
  const userId = "90000000-0000-4000-8000-0000000000a1";
  const now = new Date("2026-03-01T09:30:00.000Z");

  afterAll(async () => {
    if (db) await db.delete(user).where(eq(user.id, userId));
  });

  async function seed(deletionRequestedAt: Date | null) {
    if (!db) return;
    await db.delete(user).where(eq(user.id, userId));
    await db.insert(user).values({
      id: userId,
      name: "Security Facts Test",
      email: "security-facts-test@example.com",
      createdAt: now,
      updatedAt: now,
      deletionRequestedAt,
    });
  }

  it("reports a scheduled deletion all the way through the service", async () => {
    if (!db) return;
    await seed(now);
    const service = new AccountSecurityFactsService({
      readBaseFacts: (subjectId) => readAccountSecurityBaseFacts(db, subjectId),
      countBackupCodes: async () => 0,
    });
    expect(await service.read(userId)).toMatchObject({
      deletionRequestedAt: "2026-03-01T09:30:00.000Z",
    });
  });

  it("reports null when no deletion is scheduled", async () => {
    if (!db) return;
    await seed(null);
    expect(await readAccountSecurityBaseFacts(db, userId)).toMatchObject({
      deletionRequestedAt: null,
    });
  });
});
