import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { bidIdentityDirectory, laxAuctionsUse } from "@auction/db/schema";
import { DrizzleLaxAuctionsUseRepository } from "@auction/persistence/repositories";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { WorkerDb } from "../workers/types.js";
import { applyLaxAuctionsUseEvent } from "./lax-auctions-use.js";
import type { ProjectorDbConnection } from "./lib/projector.types.js";

const workerUrl = process.env.DATABASE_URL_WORKER;

class RolledBack extends Error {}

const FROM = new Date("2027-01-11T00:00:00Z");
const at = (day: number) => new Date(Date.UTC(2027, 0, day, 9));

/** The projector runs as `worker_app`; every case is rolled back. */
describe.skipIf(!workerUrl)("lax auctions use projector (integration)", { timeout: 30_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by workerUrl
  const owned = createDb(workerUrl!);
  const db = owned as unknown as WorkerDb;
  afterAll(async () => {
    await closeDb(owned);
  });

  async function rolledBack(work: (tx: ProjectorDbConnection) => Promise<void>): Promise<void> {
    try {
      await db.transaction(async (tx) => {
        await work(tx as unknown as ProjectorDbConnection);
        throw new RolledBack();
      });
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
    }
  }

  async function seed(tx: ProjectorDbConnection, id: string, createdAt: Date): Promise<void> {
    await tx.insert(bidIdentityDirectory).values({
      subjectId: id,
      email: `${id}@example.test`,
      name: "Person",
      identityCreatedAt: createdAt,
    });
  }

  function apply(
    tx: ProjectorDbConnection,
    event: { eventType: string; payload: unknown },
    recordingFrom: Date | null = FROM,
  ) {
    return applyLaxAuctionsUseEvent(
      {
        use: new DrizzleLaxAuctionsUseRepository(tx as never),
        accountCreatedAt: async (ids) => {
          const rows = await tx
            .select({
              id: bidIdentityDirectory.subjectId,
              at: bidIdentityDirectory.identityCreatedAt,
            })
            .from(bidIdentityDirectory);
          return new Map(rows.filter((row) => ids.includes(row.id)).map((row) => [row.id, row.at]));
        },
        recordingFrom,
      },
      event,
    );
  }

  const joined = (subjectId: string, joinedAt: Date) => ({
    eventType: "user.lax_auctions_joined",
    payload: { schemaVersion: 1, subjectId, joinedAt: joinedAt.toISOString() },
  });
  const merged = (subjectId: string, retiredSubjectId: string) => ({
    eventType: "user.identity_merged",
    payload: {
      schemaVersion: 1,
      subjectId,
      retiredSubjectId,
      mergedAt: at(20).toISOString(),
    },
  });

  async function rowOf(tx: ProjectorDbConnection, id: string) {
    const [row] = await tx.select().from(laxAuctionsUse).where(eq(laxAuctionsUse.subjectId, id));
    return row;
  }

  it("records joined once, ignores a replay, and skips accounts from before the start", async () => {
    await rolledBack(async (tx) => {
      const id = `lax-use-${randomUUID()}`;
      await apply(tx, joined(id, at(12)));
      await apply(tx, joined(id, at(14)));
      expect((await rowOf(tx, id))?.joinedAt).toEqual(at(12));

      const early = `lax-use-${randomUUID()}`;
      await apply(tx, joined(early, at(3)));
      expect(await rowOf(tx, early)).toBeUndefined();

      const off = `lax-use-${randomUUID()}`;
      await apply(tx, joined(off, at(15)), null);
      expect(await rowOf(tx, off)).toBeUndefined();
    });
  });

  it("folds a merge by the account created first, then drops the retired row, and a replay changes nothing", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      await seed(tx, keep, at(8));
      await seed(tx, retire, at(2));
      const repo = new DrizzleLaxAuctionsUseRepository(tx as never);
      await repo.recordSignIn(keep, at(18));
      await repo.recordJoined(retire, at(12));
      await repo.recordSignIn(retire, at(13));

      await apply(tx, merged(keep, retire));
      const folded = await rowOf(tx, keep);
      expect(folded).toMatchObject({
        joinedAt: at(12),
        firstSignedInAt: at(13),
        lastSignedInAt: at(18),
      });
      expect(await rowOf(tx, retire)).toBeUndefined();

      await apply(tx, merged(keep, retire));
      expect(await rowOf(tx, keep)).toEqual(folded);
    });
  });

  it("keeps the survivor's joined time on a replay when the retired account is older and was already folded", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      await seed(tx, keep, at(8));
      await seed(tx, retire, at(2));
      await new DrizzleLaxAuctionsUseRepository(tx as never).recordJoined(keep, at(12));
      // The retired account has no record, so the survivor's must stay exactly as it is.
      await apply(tx, merged(keep, retire));
      expect((await rowOf(tx, keep))?.joinedAt).toEqual(at(12));
    });
  });

  it("deletes the record when the account is erased", async () => {
    await rolledBack(async (tx) => {
      const id = `lax-use-${randomUUID()}`;
      await apply(tx, joined(id, at(12)));
      const erased = {
        eventType: "user.identity_deleted",
        payload: { schemaVersion: 1, subjectId: id, deletedAt: at(25).toISOString() },
      };
      await apply(tx, erased, null);
      await apply(tx, erased, null);
      expect(await rowOf(tx, id)).toBeUndefined();
    });
  });
});
