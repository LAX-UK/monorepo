import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bidIdentityDirectory, bidUserProfile, laxAuctionsUse, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUserListFilter } from "../interfaces/admin-user.repository.js";
import { DrizzleAdminUserReader } from "./drizzle-admin-user.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const day = (d: number, hour = 10) => new Date(Date.UTC(2027, 1, d, hour));

describe.skipIf(!HAS_DB)("clients list: LAX Auctions (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleAdminUserReader(db);
  // A run-unique search term scopes every read to this test's people.
  const run = `laxrun${randomUUID().slice(0, 8)}`;
  const id = (name: string) => `${run}-${name}`;
  const subjects = [
    "joinedDone", // joined 10 Feb, first sign-in 10 Feb, last 20 Feb
    "joinedUnfinished", // joined 12 Feb, never finished
    "existing", // first sign-in 17 Feb, last 24 Feb
    "existingEarly", // first sign-in 3 Feb
    "unrecorded", // no record
    "retired", // merged away; has a record
  ].map(id);

  beforeAll(async () => {
    await db.insert(bidIdentityDirectory).values(
      subjects.map((subjectId, index) => ({
        subjectId,
        email: `${subjectId}@example.test`,
        name: `${run} person ${index}`,
        identityCreatedAt: day(1 + index),
        mergedIntoSubjectId: subjectId === id("retired") ? id("unrecorded") : null,
      })),
    );
    await db.insert(laxAuctionsUse).values([
      {
        subjectId: id("joinedDone"),
        joinedAt: day(10),
        firstSignedInAt: day(10),
        lastSignedInAt: day(20),
      },
      { subjectId: id("joinedUnfinished"), joinedAt: day(12) },
      { subjectId: id("existing"), firstSignedInAt: day(17), lastSignedInAt: day(24) },
      { subjectId: id("existingEarly"), firstSignedInAt: day(3), lastSignedInAt: day(3) },
      { subjectId: id("retired"), firstSignedInAt: day(5), lastSignedInAt: day(5) },
    ]);
  });

  afterAll(async () => {
    await db.delete(laxAuctionsUse).where(inArray(laxAuctionsUse.subjectId, subjects));
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, subjects));
  });

  const filter = (extra: Partial<AdminUserListFilter> = {}): AdminUserListFilter => ({
    q: run,
    limit: 50,
    offset: 0,
    ...extra,
  });
  const idsFor = async (extra: Partial<AdminUserListFilter>) =>
    (await reader.list(filter(extra))).rows.map((row) => row.id).sort();

  it("joined: accounts created during a LAX Auctions sign-in, finished or not", async () => {
    expect(await idsFor({ laxAuctions: "joined" })).toEqual(
      [id("joinedDone"), id("joinedUnfinished")].sort(),
    );
  });

  it("existing: a first sign-in and no joined fact", async () => {
    expect(await idsFor({ laxAuctions: "existing" })).toEqual(
      [id("existing"), id("existingEarly")].sort(),
    );
  });

  it("signed_in: every first sign-in, and not a joined-but-unfinished account", async () => {
    expect(await idsFor({ laxAuctions: "signed_in" })).toEqual(
      [id("joinedDone"), id("existing"), id("existingEarly")].sort(),
    );
  });

  it("none: joined-but-unfinished and unrecorded accounts, and nobody who signed in", async () => {
    expect(await idsFor({ laxAuctions: "none" })).toEqual(
      [id("joinedUnfinished"), id("unrecorded")].sort(),
    );
  });

  it("leaves a retired (merged) account out of every value", async () => {
    for (const laxAuctions of ["joined", "existing", "signed_in", "none"] as const) {
      expect(await idsFor({ laxAuctions })).not.toContain(id("retired"));
    }
    expect(await idsFor({})).not.toContain(id("retired"));
  });

  it("bounds the first sign-in range: start inclusive, end exclusive", async () => {
    expect(await idsFor({ laxFirstFrom: day(10, 0), laxFirstToExclusive: day(17, 10) })).toEqual([
      id("joinedDone"),
    ]);
    expect(await idsFor({ laxFirstFrom: day(10, 10), laxFirstToExclusive: day(17, 11) })).toEqual(
      [id("joinedDone"), id("existing")].sort(),
    );
    // Someone with no first sign-in is never inside a range.
    expect(await idsFor({ laxFirstFrom: day(1, 0) })).not.toContain(id("joinedUnfinished"));
  });

  it("sorts by first sign-in, newest first, with people who have none last", async () => {
    const { rows } = await reader.list(filter({ sort: "lax_first_desc" }));
    expect(rows.map((row) => row.id)).toEqual([
      id("existing"),
      id("joinedDone"),
      id("existingEarly"),
      // No first sign-in: newest account first.
      id("unrecorded"),
      id("joinedUnfinished"),
    ]);
  });

  it("carries the three times on list rows and on detail reads", async () => {
    const { rows } = await reader.list(filter());
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(id("joinedDone"))).toMatchObject({
      laxAuctionsJoinedAt: day(10),
      laxAuctionsFirstSignedInAt: day(10),
      laxAuctionsLastSignedInAt: day(20),
    });
    expect(byId.get(id("joinedUnfinished"))).toMatchObject({
      laxAuctionsJoinedAt: day(12),
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });
    expect(byId.get(id("unrecorded"))).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });

    expect(await reader.getById(id("existing"))).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: day(17),
      laxAuctionsLastSignedInAt: day(24),
    });
    const [viaIds] = await reader.getByIds([id("existing")]);
    expect(viaIds).toMatchObject({ laxAuctionsFirstSignedInAt: day(17) });
  });

  it("counts exactly the rows the list returns for the same filter", async () => {
    const cases: Partial<AdminUserListFilter>[] = [
      {},
      { laxAuctions: "joined" },
      { laxAuctions: "existing", laxFirstFrom: day(10, 0) },
      { laxAuctions: "none" },
      { laxAuctions: "joined", createdFrom: day(2, 0) },
    ];
    for (const extra of cases) {
      const { total, rows } = await reader.list(filter(extra));
      expect(await reader.count(filter(extra))).toBe(total);
      expect(total).toBe(rows.length);
    }
  });

  it("gives a joined count by account creation that matches the list a link opens", async () => {
    // The overview links 'joined' with the Joined range, so its count uses the same fields.
    const from = day(1, 11); // after the first account was created, before the second
    const count = await reader.count({ q: run, laxAuctions: "joined", createdFrom: from });
    const { rows } = await reader.list(filter({ laxAuctions: "joined", createdFrom: from }));
    expect(count).toBe(rows.length);
    expect(count).toBe(1);
  });

  it("drops a person from the counts once their record is erased", async () => {
    const before = await reader.count({ q: run, laxAuctions: "signed_in" });
    await db.delete(laxAuctionsUse).where(inArray(laxAuctionsUse.subjectId, [id("existingEarly")]));
    expect(await reader.count({ q: run, laxAuctions: "signed_in" })).toBe(before - 1);
  });

  it("leaves a joined-via account later given a staff role out of both count and list", async () => {
    // The Clients list always sends role "client"; the overview counts with it too.
    const staffId = id("joinedThenStaff");
    const now = new Date();
    await db.insert(user).values({
      id: staffId,
      name: staffId,
      email: `${staffId}@example.test`,
      emailVerified: true,
      createdAt: day(14),
      updatedAt: now,
    });
    await db.insert(bidIdentityDirectory).values({
      subjectId: staffId,
      email: `${staffId}@example.test`,
      name: `${run} staff`,
      identityCreatedAt: day(14),
    });
    await db.insert(bidUserProfile).values({
      userId: staffId,
      role: "staff",
      staffRole: "specialist",
      createdAt: day(14),
      updatedAt: now,
    });
    await db.insert(laxAuctionsUse).values({ subjectId: staffId, joinedAt: day(14) });
    try {
      const scope: Partial<AdminUserListFilter> = {
        role: "client",
        laxAuctions: "joined",
        createdFrom: day(1, 0),
      };
      const { rows } = await reader.list(filter(scope));
      expect(rows.map((row) => row.id)).not.toContain(staffId);
      const count = await reader.count({ q: run, ...scope });
      expect(count).toBe(rows.length);
      // Without the role filter the staff account would be counted.
      expect(await reader.count({ q: run, laxAuctions: "joined", createdFrom: day(1, 0) })).toBe(
        count + 1,
      );
    } finally {
      await db.delete(laxAuctionsUse).where(eq(laxAuctionsUse.subjectId, staffId));
      await db.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, staffId));
      await db.delete(user).where(eq(user.id, staffId));
    }
  });
});
