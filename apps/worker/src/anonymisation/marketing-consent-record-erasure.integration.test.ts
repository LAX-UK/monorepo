import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { marketingConsentRecord, user } from "@auction/db/schema";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { WorkerDb } from "../workers/types.js";
import { BID_ANONYMISATION_RULES } from "./bid-personal-data-policy.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Erasing an account deletes the marketing choices carried against its payments and identity
 * checks, and leaves other people's alone. Run as `worker_app`.
 */
describe.skipIf(!ownerUrl || !workerUrl)("erasing marketing consent records (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const subject = `consent-erase-${run}`;
  const other = `consent-erase-other-${run}`;
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(ownerUrl!);
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const workerConnection = createDb(workerUrl!);
  const worker = workerConnection as unknown as WorkerDb;
  const rule = BID_ANONYMISATION_RULES.find((r) => r.table === "marketing_consent_record");
  const at = new Date("2026-12-01T10:00:00Z");

  afterAll(async () => {
    await owner.delete(user).where(inArray(user.id, [subject, other]));
    await closeDb(owner);
    await closeDb(workerConnection);
  });

  it("removes the person's records and nobody else's", async () => {
    await owner.insert(user).values(
      [subject, other].map((id) => ({
        id,
        name: "Consent Erase Test",
        email: `${id}@example.test`,
        emailVerified: true,
        createdAt: at,
        updatedAt: at,
      })),
    );
    const base = {
      consentVersion: 1,
      consentChosenAt: at,
      marketingOffered: true,
      fbp: "fb.1.1.2",
    };
    await owner.insert(marketingConsentRecord).values([
      { ...base, subjectId: subject, actionKind: "payment", actionId: `pay-${run}` },
      { ...base, subjectId: subject, actionKind: "kyc_session", actionId: `kyc-${run}` },
      { ...base, subjectId: other, actionKind: "payment", actionId: `pay-other-${run}` },
    ]);
    const counts = await worker.transaction((tx) =>
      (rule as NonNullable<typeof rule>).apply(tx as never, {
        subjectIds: [subject],
        personalLegalEntityIds: [],
        pseudonym: "Deleted user 7F3A",
      }),
    );
    expect(counts).toBe(2);
    const left = await owner
      .select({ id: marketingConsentRecord.subjectId })
      .from(marketingConsentRecord)
      .where(inArray(marketingConsentRecord.subjectId, [subject, other]));
    expect(left).toEqual([{ id: other }]);
  });
});
