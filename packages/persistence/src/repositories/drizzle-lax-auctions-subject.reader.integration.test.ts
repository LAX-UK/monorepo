import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bidUserProfile, user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleLaxAuctionsSubjectReader } from "./drizzle-lax-auctions-subject.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("lax auctions subject reader (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleLaxAuctionsSubjectReader(db);
  const created: string[] = [];
  const now = new Date();

  async function seed(profile: Partial<typeof bidUserProfile.$inferInsert>) {
    const id = `lax-auctions-subject-${randomUUID()}`;
    created.push(id);
    await db.insert(user).values({
      id,
      name: id,
      email: `${id}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db
      .insert(bidUserProfile)
      .values({ userId: id, createdAt: now, updatedAt: now, ...profile });
    return id;
  }

  afterAll(async () => {
    for (const id of created) await db.delete(user).where(eq(user.id, id));
  });

  it("accepts a live client", async () => {
    expect(await reader.isRecordable(await seed({}))).toBe(true);
  });

  it("refuses a subject with no profile", async () => {
    expect(await reader.isRecordable(`missing-${randomUUID()}`)).toBe(false);
  });

  it("refuses a subject retired by a merge", async () => {
    const id = await seed({ mergedIntoSubjectId: "canonical-subject" });
    expect(await reader.isRecordable(id)).toBe(false);
  });

  it("refuses a staff profile", async () => {
    expect(await reader.isRecordable(await seed({ role: "staff", staffRole: "specialist" }))).toBe(
      false,
    );
  });
});
