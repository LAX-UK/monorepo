import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { laxAuctionsUse } from "@auction/db/schema";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { WorkerDb } from "../workers/types.js";
import { BID_ANONYMISATION_RULES } from "./bid-personal-data-policy.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Erasing an account deletes its LAX Auctions record, including the record of an account that was
 * merged into it, and leaves other people's records alone. Run as `worker_app`.
 */
describe.skipIf(!ownerUrl || !workerUrl)("erasing LAX Auctions use (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const subject = `lax-use-erase-${run}`;
  const alias = `lax-use-erase-alias-${run}`;
  const other = `lax-use-erase-other-${run}`;
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(ownerUrl!);
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const workerConnection = createDb(workerUrl!);
  const worker = workerConnection as unknown as WorkerDb;
  const rule = BID_ANONYMISATION_RULES.find((r) => r.table === "lax_auctions_use");
  const at = new Date("2027-01-11T09:00:00Z");

  afterAll(async () => {
    await owner
      .delete(laxAuctionsUse)
      .where(inArray(laxAuctionsUse.subjectId, [subject, alias, other]));
    await closeDb(owner);
    await closeDb(workerConnection);
  });

  it("is a delete rule that holds no fields", () => {
    expect(rule?.treatment).toBe("delete");
    expect(rule?.fields).toEqual([]);
  });

  it("removes the person's row and their merged alias's, and nobody else's", async () => {
    await owner.insert(laxAuctionsUse).values([
      { subjectId: subject, joinedAt: at, firstSignedInAt: at, lastSignedInAt: at },
      { subjectId: alias, firstSignedInAt: at, lastSignedInAt: at },
      { subjectId: other, joinedAt: at },
    ]);
    const counts = await worker.transaction((tx) =>
      (rule as NonNullable<typeof rule>).apply(tx as never, {
        subjectIds: [subject, alias],
        personalLegalEntityIds: [],
        pseudonym: "Deleted user 7F3A",
      }),
    );
    expect(counts).toBe(2);
    const left = await owner
      .select({ id: laxAuctionsUse.subjectId })
      .from(laxAuctionsUse)
      .where(inArray(laxAuctionsUse.subjectId, [subject, alias, other]));
    expect(left).toEqual([{ id: other }]);
  });
});
