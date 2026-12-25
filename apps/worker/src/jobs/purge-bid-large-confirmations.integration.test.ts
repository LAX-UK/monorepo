import { randomUUID } from "node:crypto";
import { LARGE_BID_CONFIRMATION_TTL_MS } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import { bidLargeConfirmationUse } from "@auction/db/schema";
import { DrizzleTransactionRunner } from "@auction/persistence/repositories";
import { inArray } from "drizzle-orm";
import pino from "pino";
import { afterAll, describe, expect, it } from "vitest";
import {
  BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS,
  bidLargeConfirmationPurgeCutoff,
  purgeBidLargeConfirmations,
} from "./purge-bid-large-confirmations.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * The daily purge of used large-bid confirmation tokens, run as `worker_app` against real rows:
 * rows past token expiry plus the margin go, and fresh or recently expired rows stay. Skipped
 * where the role is not set up.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "purging used bid confirmation tokens as worker_app (integration)",
  () => {
    const run = randomUUID().slice(0, 8);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(ownerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const worker = createDb(workerUrl!);
    const runner = new DrizzleTransactionRunner(worker as never);
    const ids: string[] = [];

    async function used(label: string, usedAt: Date): Promise<string> {
      const tokenId = `purge-test:${run}:${label}`;
      await owner.insert(bidLargeConfirmationUse).values({ tokenId, usedAt });
      ids.push(tokenId);
      return tokenId;
    }

    async function remaining(): Promise<string[]> {
      const rows = await owner
        .select({ id: bidLargeConfirmationUse.tokenId })
        .from(bidLargeConfirmationUse)
        .where(inArray(bidLargeConfirmationUse.tokenId, ids));
      return rows.map((r) => r.id);
    }

    afterAll(async () => {
      if (ids.length > 0) {
        await owner
          .delete(bidLargeConfirmationUse)
          .where(inArray(bidLargeConfirmationUse.tokenId, ids));
      }
    });

    it("deletes rows past expiry plus the margin and keeps fresh and recently expired ones", async () => {
      const now = new Date();
      const past = LARGE_BID_CONFIRMATION_TTL_MS + BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS;
      const old = await used("old", new Date(now.getTime() - past - 60_000));
      const ancient = await used("ancient", new Date("2020-01-01T00:00:00Z"));
      const fresh = await used("fresh", now);
      const expiredButInMargin = await used(
        "in-margin",
        new Date(now.getTime() - LARGE_BID_CONFIRMATION_TTL_MS - 86_400_000),
      );
      const justInside = await used("just-inside", new Date(now.getTime() - past + 60_000));

      const result = await purgeBidLargeConfirmations({
        transactionRunner: runner,
        log: pino({ level: "silent" }),
        now,
      });

      expect(result.deleted).toBeGreaterThanOrEqual(2);
      const left = await remaining();
      expect(left).not.toContain(old);
      expect(left).not.toContain(ancient);
      expect(left).toEqual(expect.arrayContaining([fresh, expiredButInMargin, justInside]));
    });

    it("keeps a row used exactly at the cut-off and deletes one a millisecond earlier", async () => {
      const now = new Date();
      const cutoff = bidLargeConfirmationPurgeCutoff(now);
      const atCutoff = await used("at-cutoff", cutoff);
      const beforeCutoff = await used("before-cutoff", new Date(cutoff.getTime() - 1));

      await purgeBidLargeConfirmations({
        transactionRunner: runner,
        log: pino({ level: "silent" }),
        now,
      });

      const left = await remaining();
      expect(left).toContain(atCutoff);
      expect(left).not.toContain(beforeCutoff);
    });

    it("deletes in several batches and a second run finds nothing more", async () => {
      const long = new Date("2019-01-01T00:00:00Z");
      for (const n of [1, 2, 3, 4, 5]) await used(`batch-${n}`, long);
      const log = pino({ level: "silent" });
      const first = await purgeBidLargeConfirmations({
        transactionRunner: runner,
        log,
        batchSize: 2,
      });
      expect(first.deleted).toBeGreaterThanOrEqual(5);
      expect(first.batches).toBeGreaterThanOrEqual(3);
      const second = await purgeBidLargeConfirmations({ transactionRunner: runner, log });
      expect(second.deleted).toBe(0);
    });
  },
);
