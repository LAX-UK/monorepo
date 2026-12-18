import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { purgeEnquiryInboundQuarantine } from "../jobs/purge-enquiry-inbound-quarantine.js";
import { DrizzleEnquiryQuarantinePurgeRepository } from "./drizzle-enquiry-quarantine-purge.repository.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Runs the quarantine purge as `worker_app`, the role the nightly job connects with: it fails with
 * `permission denied for table enquiry_inbound_quarantine` if the role lacks SELECT or DELETE.
 */
describe.skipIf(!ownerUrl || !workerUrl)("enquiry quarantine purge as worker_app", () => {
  const tag = randomUUID().slice(0, 8);
  const due = { pending: `due-pending-${tag}`, reviewed: `due-reviewed-${tag}` };
  const kept = `kept-${tag}`;
  let owner: pg.Pool;
  const staffId = `purge-staff-${tag}`;
  let enquiryId = "";

  beforeAll(async () => {
    if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
    owner = new pg.Pool({ connectionString: ownerUrl });
    await applyApplicationRoleGrants(ownerUrl);
    await owner.query(
      `insert into enquiry_inbound_quarantine
         (provider_message_id, reason, from_address, subject, body, received_at, purge_at,
          status, reviewed_at)
       values
         ($1, 'unmatched', 'sender@example.test', 'Old', 'Old', now() - interval '31 days',
          now() - interval '1 day', 'pending', null),
         ($2, 'bad_token', 'sender@example.test', 'Old', 'Old', now() - interval '40 days',
          now() - interval '10 days', 'dismissed', now() - interval '35 days'),
         ($3, 'unmatched', 'sender@example.test', 'New', 'New', now(),
          now() + interval '30 days', 'pending', null)`,
      [due.pending, due.reviewed, kept],
    );
    const enquiry = await owner.query<{ id: string }>(
      `insert into marketing_enquiry (topic, name, email, message)
       values ('buying', 'Sam Sender', $1, 'Hello') returning id`,
      [`purge-${tag}@example.test`],
    );
    enquiryId = enquiry.rows[0]?.id ?? "";
    await owner.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Staff', $2, true, now(), now()), ($3, 'Staff', $4, true, now(), now())`,
      [staffId, `${staffId}@example.test`, `${staffId}-b`, `${staffId}-b@example.test`],
    );
    await owner.query(
      `insert into marketing_enquiry_reply_draft (enquiry_id, user_id, body, updated_at)
       values ($1, $2, 'Old draft', now() - interval '31 days'),
              ($1, $3, 'Recent draft', now() - interval '29 days')`,
      [enquiryId, staffId, `${staffId}-b`],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.query("delete from marketing_enquiry where id = $1", [enquiryId]);
    await owner.query('delete from "user" where id = any($1::text[])', [
      [staffId, `${staffId}-b`],
    ]);
    await owner.query(
      "delete from enquiry_inbound_quarantine where provider_message_id = any($1::text[])",
      [[due.pending, due.reviewed, kept]],
    );
    await owner.end();
  });

  it("deletes held mail past purge_at, reviewed or not, keeps the rest, and a second run deletes nothing", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const repository = new DrizzleEnquiryQuarantinePurgeRepository(createDb(workerUrl!));
    const log = { info: () => {} };

    const first = await purgeEnquiryInboundQuarantine({ repository, log });
    expect(first.deleted).toBeGreaterThanOrEqual(2);
    // The same run deletes reply drafts last saved 30 days ago or more and keeps newer ones.
    expect(first.draftsDeleted).toBeGreaterThanOrEqual(1);
    const drafts = await owner.query<{ body: string }>(
      "select body from marketing_enquiry_reply_draft where enquiry_id = $1",
      [enquiryId],
    );
    expect(drafts.rows).toEqual([{ body: "Recent draft" }]);

    const remaining = await owner.query<{ provider_message_id: string }>(
      "select provider_message_id from enquiry_inbound_quarantine where provider_message_id = any($1::text[])",
      [[due.pending, due.reviewed, kept]],
    );
    expect(remaining.rows.map((row) => row.provider_message_id)).toEqual([kept]);

    const second = await purgeEnquiryInboundQuarantine({ repository, log });
    expect(second).toEqual({ deleted: 0, batches: 0, draftsDeleted: 0 });
  });
});
