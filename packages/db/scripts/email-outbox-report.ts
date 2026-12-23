import { appendFileSync } from "node:fs";
import pg from "pg";
import {
  type OutboxReportData,
  STUCK_AFTER_MINUTES,
  parseHours,
  renderReport,
  shortError,
} from "../src/scripts/email-outbox-report-format.js";
import { buildPgConnectionConfig } from "../src/ssl.js";

/**
 * Read-only report on email_outbox for the last HOURS hours (1, 6, 24 or 72; default 24). Runs
 * SELECTs only, in a READ ONLY transaction, and refuses to run unless APP_ENV=test. Never selects
 * to_snapshot, vars or any address column.
 */
async function main(): Promise<void> {
  if (process.env.APP_ENV !== "test") throw new Error("Refusing to run: APP_ENV must be test");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const hours = parseHours(process.env.HOURS);

  const client = new pg.Client(buildPgConnectionConfig(url));
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET TRANSACTION READ ONLY");
    const window = "created_at >= now() - make_interval(hours => $1::int)";

    const groups = await client.query(
      `select template, status, category, stream, count(*)::int as count
         from email_outbox where ${window}
        group by template, status, category, stream
        order by template, status, category, stream`,
      [hours],
    );
    const unsent = await client.query(
      `select template, status, attempts, last_error,
              floor(extract(epoch from (now() - created_at)) / 60)::int as age_minutes
         from email_outbox where ${window} and status <> 'sent'
        order by created_at desc limit 50`,
      [hours],
    );
    // Same lease as the worker (drizzle-email-outbox.repository.ts recoverStaleForDispatch).
    const stuck = await client.query(
      `select (message_id is null) as no_message_id, count(*)::int as count
         from email_outbox
        where ${window} and status = 'sending'
          and coalesce(next_attempt_at, created_at) < now() - make_interval(mins => $2::int)
        group by 1`,
      [hours, STUCK_AFTER_MINUTES],
    );
    const withId = await client.query(
      `select count(*)::int as count from email_outbox
        where ${window} and message_id is not null`,
      [hours],
    );
    const suppressionTotals = await client.query(
      "select reason, count(*)::int as count from email_suppression group by reason order by reason",
    );
    const windowSuppressed = await client.query(
      `select coalesce(o.last_error = 'suppressed_after_enqueue', false) as after_enqueue, s.reason,
              count(*)::int as count
         from email_outbox o
         left join email_suppression s on s.email_hash = o.to_email_hash
        where o.created_at >= now() - make_interval(hours => $1::int) and o.status = 'suppressed'
        group by 1, 2 order by 1, 2`,
      [hours],
    );
    await client.query("ROLLBACK");

    const data: OutboxReportData = {
      hours,
      generatedAt: new Date(),
      groups: groups.rows,
      unsent: unsent.rows.map((r) => ({
        template: r.template,
        status: r.status,
        attempts: r.attempts,
        ageMinutes: r.age_minutes,
        lastError: r.last_error === null ? null : shortError(r.last_error),
      })),
      stuckSending: stuck.rows.find((r) => r.no_message_id)?.count ?? 0,
      sentConfirmationNotSaved: stuck.rows.find((r) => !r.no_message_id)?.count ?? 0,
      withProviderMessageId: withId.rows[0]?.count ?? 0,
      suppressionTotals: suppressionTotals.rows,
      suppressedBreakdown: windowSuppressed.rows.map((r) => ({
        when: r.after_enqueue ? "after_enqueue" : "insert",
        reason: r.reason,
        count: r.count,
      })),
    };
    const report = renderReport(data);
    console.log(report);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Print the message only: a driver error object can carry connection details.
  console.error(error instanceof Error ? error.message : "email outbox report failed");
  process.exit(1);
});
