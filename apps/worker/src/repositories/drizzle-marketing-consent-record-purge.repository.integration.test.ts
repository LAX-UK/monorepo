import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { purgeStaleMarketingConsentRecords } from "../jobs/purge-stale-marketing-consent-records.js";
import { DrizzleMarketingConsentRecordPurgeRepository } from "./drizzle-marketing-consent-record-purge.repository.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** Runs the purge as `worker_app`, which holds SELECT and DELETE on the table only. */
describe.skipIf(!ownerUrl || !workerUrl)("marketing consent record purge as worker_app", () => {
  const tag = randomUUID().slice(0, 8);
  const subjectId = `consent-purge-${tag}`;
  const actions = {
    oldUnused: `old-unused-${tag}`,
    oldUsed: `old-used-${tag}`,
    recent: `recent-${tag}`,
  };
  let owner: pg.Pool;

  beforeAll(async () => {
    if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
    owner = new pg.Pool({ connectionString: ownerUrl });
    await applyApplicationRoleGrants(ownerUrl);
    await owner.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Consent Purge', $2, true, now(), now())`,
      [subjectId, `${subjectId}@example.test`],
    );
    await owner.query(
      `insert into marketing_consent_record
         (subject_id, action_kind, action_id, consent_version, consent_chosen_at,
          marketing_offered, captured_at, used_at)
       values
         ($1, 'payment', $2, 1, now() - interval '100 days', true, now() - interval '91 days', null),
         ($1, 'payment', $3, 1, now() - interval '100 days', true, now() - interval '95 days',
          now() - interval '94 days'),
         ($1, 'payment', $4, 1, now() - interval '10 days', true, now() - interval '89 days', null)`,
      [subjectId, actions.oldUnused, actions.oldUsed, actions.recent],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.query('delete from "user" where id = $1', [subjectId]);
    await owner.end();
  });

  it("deletes records captured over 90 days ago, used or not, and keeps newer ones", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const repository = new DrizzleMarketingConsentRecordPurgeRepository(createDb(workerUrl!));
    const log = { info: () => {} } as never;

    const deleted = await purgeStaleMarketingConsentRecords({
      marketingConsentRecordPurgeRepo: repository,
      log,
    });
    expect(deleted).toBeGreaterThanOrEqual(2);

    const remaining = await owner.query<{ action_id: string }>(
      "select action_id from marketing_consent_record where subject_id = $1",
      [subjectId],
    );
    expect(remaining.rows.map((row) => row.action_id)).toEqual([actions.recent]);
  });
});
