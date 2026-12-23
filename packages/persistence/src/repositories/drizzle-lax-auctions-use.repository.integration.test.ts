import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { laxAuctionsUse } from "@auction/db/schema";
import {
  type LaxAuctionsUse,
  recordLaxAuctionsJoined,
  recordLaxAuctionsSignIn,
} from "@auction/domain";
import { inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleLaxAuctionsUseRepository } from "./drizzle-lax-auctions-use.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const at = (minute: number) => new Date(Date.UTC(2027, 0, 11, 9, minute));

describe.skipIf(!HAS_DB)("lax auctions use repository (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repository = new DrizzleLaxAuctionsUseRepository(db);
  const subjects: string[] = [];
  const subject = () => {
    const id = `lax-auctions-use-${randomUUID()}`;
    subjects.push(id);
    return id;
  };

  afterAll(async () => {
    await db.delete(laxAuctionsUse).where(inArray(laxAuctionsUse.subjectId, subjects));
  });

  it("has no record until something is recorded", async () => {
    expect(await repository.find(subject())).toBeNull();
  });

  it("sets first and last together on the first sign-in", async () => {
    const id = subject();
    await repository.recordSignIn(id, at(5));
    expect(await repository.find(id)).toEqual({
      joinedAt: null,
      firstSignedInAt: at(5),
      lastSignedInAt: at(5),
    });
  });

  it("keeps the earliest first and the latest last whatever order sign-ins arrive in", async () => {
    const id = subject();
    for (const minute of [30, 10, 50, 20, 50]) await repository.recordSignIn(id, at(minute));
    expect(await repository.find(id)).toMatchObject({
      firstSignedInAt: at(10),
      lastSignedInAt: at(50),
    });
  });

  it("gives the same answer for concurrent calls as for any single order", async () => {
    const id = subject();
    const minutes = Array.from({ length: 24 }, (_, i) => (i * 7) % 59);
    await Promise.all(minutes.map((minute) => repository.recordSignIn(id, at(minute))));
    expect(await repository.find(id)).toMatchObject({
      firstSignedInAt: at(Math.min(...minutes)),
      lastSignedInAt: at(Math.max(...minutes)),
    });
  });

  it("matches the domain rule for every order of the same facts (parity)", async () => {
    const joined = at(1);
    const signIns = [at(40), at(15), at(33)];
    const orders: ("joined" | number)[][] = [
      ["joined", 0, 1, 2],
      [0, "joined", 1, 2],
      [2, 1, 0, "joined"],
      [1, 0, 2, "joined"],
    ];
    for (const order of orders) {
      const id = subject();
      let expected: LaxAuctionsUse | null = null;
      for (const step of order) {
        if (step === "joined") {
          await repository.recordJoined(id, joined);
          expected = recordLaxAuctionsJoined(expected, joined);
        } else {
          const when = signIns[step] as Date;
          await repository.recordSignIn(id, when);
          expected = recordLaxAuctionsSignIn(expected, when);
        }
      }
      expect(await repository.find(id), order.join(",")).toEqual(expected);
    }
  });

  it("sets joined once and never moves it, and a joined-only row takes its first sign-in", async () => {
    const id = subject();
    await repository.recordJoined(id, at(10));
    await repository.recordJoined(id, at(2));
    expect(await repository.find(id)).toEqual({
      joinedAt: at(10),
      firstSignedInAt: null,
      lastSignedInAt: null,
    });
    await repository.recordSignIn(id, at(20));
    expect(await repository.find(id)).toEqual({
      joinedAt: at(10),
      firstSignedInAt: at(20),
      lastSignedInAt: at(20),
    });
  });

  const merge = (
    survivingSubjectId: string,
    retiredSubjectId: string,
    surviving: Date,
    retired: Date,
  ) => ({
    survivingSubjectId,
    retiredSubjectId,
    resolveCreatedAt: async () => ({ surviving, retired }),
  });

  describe("merging two accounts", () => {
    const older = new Date("2027-01-02T00:00:00Z");
    const newer = new Date("2027-01-05T00:00:00Z");

    it("keeps the earliest first, the latest last, and the joined time of the older account", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordSignIn(keep, at(30));
      await repository.recordSignIn(keep, at(50));
      await repository.recordJoined(retire, at(1));
      await repository.recordSignIn(retire, at(10));
      await repository.recordSignIn(retire, at(40));
      await repository.foldMerged(merge(keep, retire, newer, older));
      expect(await repository.find(keep)).toEqual({
        joinedAt: at(1),
        firstSignedInAt: at(10),
        lastSignedInAt: at(50),
      });
      expect(await repository.find(retire)).toBeNull();
    });

    it("keeps the survivor's joined time when the survivor is the older account", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordJoined(keep, at(3));
      await repository.recordJoined(retire, at(1));
      await repository.foldMerged(merge(keep, retire, older, newer));
      expect(await repository.find(keep)).toMatchObject({ joinedAt: at(3) });
    });

    it("creates the survivor's row when it had none", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordSignIn(retire, at(7));
      await repository.foldMerged(merge(keep, retire, newer, older));
      expect(await repository.find(keep)).toEqual({
        joinedAt: null,
        firstSignedInAt: at(7),
        lastSignedInAt: at(7),
      });
    });

    it("changes nothing when the retired account has no record, or when replayed", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordJoined(keep, at(3));
      await repository.foldMerged(merge(keep, retire, newer, older));
      expect(await repository.find(keep)).toMatchObject({ joinedAt: at(3) });
      await repository.recordJoined(retire, at(1));
      await repository.foldMerged(merge(keep, retire, newer, older));
      const once = await repository.find(keep);
      await repository.foldMerged(merge(keep, retire, newer, older));
      expect(await repository.find(keep)).toEqual(once);
    });

    it("loses no sign-in that arrives for the survivor while the fold runs", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordSignIn(keep, at(20));
      await repository.recordSignIn(retire, at(5));
      await Promise.all([
        repository.foldMerged(merge(keep, retire, newer, older)),
        repository.recordSignIn(keep, at(55)),
      ]);
      expect(await repository.find(keep)).toMatchObject({
        firstSignedInAt: at(5),
        lastSignedInAt: at(55),
      });
    });

    it("runs inside a caller's transaction", async () => {
      const keep = subject();
      const retire = subject();
      await repository.recordSignIn(retire, at(9));
      await db.transaction(async (tx) => {
        await new DrizzleLaxAuctionsUseRepository(tx).foldMerged(merge(keep, retire, newer, older));
      });
      expect(await repository.find(keep)).toMatchObject({ firstSignedInAt: at(9) });
    });
  });

  it("never asks for creation times when the retired account has no record", async () => {
    const keep = subject();
    const retire = subject();
    await repository.recordJoined(keep, at(3));
    let asked = false;
    await repository.foldMerged({
      survivingSubjectId: keep,
      retiredSubjectId: retire,
      resolveCreatedAt: async () => {
        asked = true;
        return null;
      },
    });
    expect(asked).toBe(false);
    expect(await repository.find(keep)).toMatchObject({ joinedAt: at(3) });
  });

  it("drops the retired record without a fold when the times are gone, and keeps the survivor", async () => {
    const keep = subject();
    const retire = subject();
    await repository.recordSignIn(keep, at(20));
    await repository.recordJoined(retire, at(1));
    await repository.foldMerged({
      survivingSubjectId: keep,
      retiredSubjectId: retire,
      resolveCreatedAt: async () => null,
    });
    expect(await repository.find(retire)).toBeNull();
    expect(await repository.find(keep)).toEqual({
      joinedAt: null,
      firstSignedInAt: at(20),
      lastSignedInAt: at(20),
    });
  });

  it("leaves both records alone when the times cannot be read yet", async () => {
    const keep = subject();
    const retire = subject();
    await repository.recordJoined(retire, at(1));
    await expect(
      repository.foldMerged({
        survivingSubjectId: keep,
        retiredSubjectId: retire,
        resolveCreatedAt: async () => {
          throw new Error("not yet");
        },
      }),
    ).rejects.toThrow("not yet");
    expect(await repository.find(retire)).toMatchObject({ joinedAt: at(1) });
    expect(await repository.find(keep)).toBeNull();
  });

  it("deletes a person's record, and a second delete changes nothing", async () => {
    const id = subject();
    await repository.recordJoined(id, at(1));
    await repository.deleteForSubject(id);
    await repository.deleteForSubject(id);
    expect(await repository.find(id)).toBeNull();
  });

  it("moves updated_at when a row is changed again", async () => {
    const id = subject();
    await repository.recordSignIn(id, at(1));
    await db.execute(
      sql`update lax_auctions_use set updated_at = now() - interval '1 day' where subject_id = ${id}`,
    );
    await repository.recordSignIn(id, at(2));
    const result = await db.execute<{ fresh: boolean }>(
      sql`select updated_at > now() - interval '1 hour' as fresh from lax_auctions_use where subject_id = ${id}`,
    );
    expect(result.rows[0]?.fresh).toBe(true);
  });

  describe("the table's own checks", () => {
    /** The constraint a row is refused by, or "accepted". Values are first/last/joined in SQL. */
    async function outcome(joined: string, first: string, last: string) {
      const id = subject();
      try {
        await db.execute(
          sql`insert into lax_auctions_use (subject_id, joined_at, first_signed_in_at, last_signed_in_at)
              values (${id}, ${sql.raw(joined)}, ${sql.raw(first)}, ${sql.raw(last)})`,
        );
      } catch (error) {
        const failure = error as { constraint?: string; cause?: { constraint?: string } };
        return failure.cause?.constraint ?? failure.constraint ?? "other";
      }
      return "accepted";
    }

    it("refuses a first sign-in without a last, and a last without a first", async () => {
      expect(await outcome("null", "now()", "null")).toBe("lax_auctions_use_sign_ins_together");
      expect(await outcome("now()", "null", "now()")).toBe("lax_auctions_use_sign_ins_together");
    });

    it("refuses a last sign-in before the first", async () => {
      expect(await outcome("null", "now()", "now() - interval '1 minute'")).toBe(
        "lax_auctions_use_sign_in_order",
      );
    });

    it("refuses a row that states nothing", async () => {
      expect(await outcome("null", "null", "null")).toBe("lax_auctions_use_has_fact");
    });

    it("accepts joined alone, and a full row", async () => {
      expect(await outcome("now()", "null", "null")).toBe("accepted");
      expect(await outcome("now()", "now()", "now()")).toBe("accepted");
    });
  });
});
