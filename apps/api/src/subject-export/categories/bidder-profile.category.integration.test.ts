import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bidUserProfile, laxAuctionsUse } from "@auction/db/schema";
import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BidderProfileCategory } from "./bidder-profile.category.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Download my data: the bidder profile shows LAX Auctions use, and empty values with no record. */
describe.skipIf(!HAS_DB)("Download my data: bidder profile LAX Auctions (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const used = `bp-used-${run}`;
  const unused = `bp-unused-${run}`;
  const noProfile = `bp-noprofile-${run}`;
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const category = new BidderProfileCategory({
    db,
    files: {} as never,
    webOrigin: "https://bid.example",
  });
  const joined = new Date("2027-01-11T09:00:00Z");
  const first = new Date("2027-01-12T09:00:00Z");
  const last = new Date("2027-02-01T10:30:00Z");

  beforeAll(async () => {
    const now = new Date();
    await db.execute(sql`
      insert into "user" (id, name, email, email_verified, created_at, updated_at)
      values (${used}, 'Used', ${`${used}@integration.test`}, true, ${now}, ${now}),
             (${unused}, 'Unused', ${`${unused}@integration.test`}, true, ${now}, ${now})`);
    await db.insert(bidUserProfile).values([
      { userId: used, createdAt: now, updatedAt: now },
      { userId: unused, createdAt: now, updatedAt: now },
    ]);
    await db.insert(laxAuctionsUse).values([
      { subjectId: used, joinedAt: joined, firstSignedInAt: first, lastSignedInAt: last },
      { subjectId: noProfile, joinedAt: joined },
    ]);
  });

  afterAll(async () => {
    await db.delete(laxAuctionsUse).where(inArray(laxAuctionsUse.subjectId, [used, noProfile]));
    await db.execute(sql`delete from "user" where id in (${used}, ${unused})`);
  });

  const read = async (subject: string) => (await category.readPage(subject, null)).records[0];

  it("includes the three fields when there is a record", async () => {
    expect(await read(used)).toMatchObject({
      laxAuctionsJoinedAt: joined.toISOString(),
      laxAuctionsFirstSignedInAt: first.toISOString(),
      laxAuctionsLastSignedInAt: last.toISOString(),
    });
  });

  it("shows them empty when there is no record", async () => {
    expect(await read(unused)).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });
  });

  it("still exports the record when Bid has no profile for the person yet", async () => {
    expect(await read(noProfile)).toEqual({
      id: noProfile,
      origin: "provided",
      laxAuctionsJoinedAt: joined.toISOString(),
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });
  });

  it("exports nothing for a person with neither a profile nor a record", async () => {
    expect(await read(`bp-nobody-${run}`)).toBeUndefined();
  });
});
