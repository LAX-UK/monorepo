import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { bidIdentityDirectory, laxAuctionsUse, projectorState } from "@auction/db/schema";
import { DrizzleLaxAuctionsUseRepository } from "@auction/persistence/repositories";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleLaxAuctionsMergeAccountReader } from "../repositories/drizzle-lax-auctions-merge-account.reader.js";
import type { WorkerDb } from "../workers/types.js";
import { BID_IDENTITY_DIRECTORY_PROJECTOR } from "./bid-identity-directory.js";
import { LaxAuctionsUseNotReady, applyLaxAuctionsUseEvent } from "./lax-auctions-use.js";
import type { ProjectorDbConnection } from "./lib/projector.types.js";

const workerUrl = process.env.DATABASE_URL_WORKER;

class RolledBack extends Error {}

const FROM = new Date("2027-01-11T00:00:00Z");
const at = (day: number) => new Date(Date.UTC(2027, 0, day, 9));
const EVENT_ID = 900_000_000;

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

  /** Says where the identity directory has got to, inside the rolled-back transaction. */
  async function directoryAt(tx: ProjectorDbConnection, lastProcessedEventId: number) {
    await tx
      .insert(projectorState)
      .values({ projectorName: BID_IDENTITY_DIRECTORY_PROJECTOR, lastProcessedEventId })
      .onConflictDoUpdate({
        target: projectorState.projectorName,
        set: { lastProcessedEventId },
      });
  }

  function apply(
    tx: ProjectorDbConnection,
    event: { id?: number; eventType: string; payload: unknown },
    recordingFrom: Date | null = FROM,
  ) {
    return applyLaxAuctionsUseEvent(
      {
        use: new DrizzleLaxAuctionsUseRepository(tx as never),
        accounts: new DrizzleLaxAuctionsMergeAccountReader(tx),
        recordingFrom,
      },
      { id: EVENT_ID, ...event },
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
      await directoryAt(tx, EVENT_ID);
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

  it("leaves the survivor as it is on a replay when the retired account had no record", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      await seed(tx, keep, at(8));
      await seed(tx, retire, at(2));
      await directoryAt(tx, EVENT_ID);
      await new DrizzleLaxAuctionsUseRepository(tx as never).recordJoined(keep, at(12));
      await apply(tx, merged(keep, retire));
      expect((await rowOf(tx, keep))?.joinedAt).toEqual(at(12));
    });
  });

  it("drops the retired record when an account was erased and the directory has caught up", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      // Neither account is in the directory any more, and the directory is past this event.
      await directoryAt(tx, EVENT_ID);
      const repo = new DrizzleLaxAuctionsUseRepository(tx as never);
      await repo.recordJoined(retire, at(12));
      await repo.recordSignIn(keep, at(18));

      await apply(tx, merged(keep, retire));
      expect(await rowOf(tx, retire)).toBeUndefined();
      expect(await rowOf(tx, keep)).toMatchObject({ firstSignedInAt: at(18), joinedAt: null });
    });
  });

  it("replays from the start over a merge whose survivor was erased later, ending with no record", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      await directoryAt(tx, EVENT_ID + 1);
      await apply(tx, joined(retire, at(12)));
      await apply(tx, merged(keep, retire));
      await apply(tx, {
        eventType: "user.identity_deleted",
        payload: { schemaVersion: 1, subjectId: keep, deletedAt: at(25).toISOString() },
      });
      expect(await rowOf(tx, retire)).toBeUndefined();
      expect(await rowOf(tx, keep)).toBeUndefined();
    });
  });

  it("waits, by failing, while the directory has not yet applied the merge", async () => {
    await rolledBack(async (tx) => {
      const keep = `lax-use-${randomUUID()}`;
      const retire = `lax-use-${randomUUID()}`;
      await directoryAt(tx, EVENT_ID - 1);
      await new DrizzleLaxAuctionsUseRepository(tx as never).recordJoined(retire, at(12));
      await expect(apply(tx, merged(keep, retire))).rejects.toBeInstanceOf(LaxAuctionsUseNotReady);
      expect(await rowOf(tx, retire)).toBeDefined();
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
