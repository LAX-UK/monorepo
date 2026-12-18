import { appendFileSync } from "node:fs";
import pg from "pg";
import {
  type OutboxGroup,
  type ReasonCount,
  type ReportData,
  STUCK_AFTER_MINUTES,
  type UnsentRow,
  parseHours,
  renderReport,
} from "../src/scripts/email-outbox-report-format.js";
import { buildPgConnectionConfig } from "../src/ssl.js";

/**
 * Read-only report on email_outbox for the last HOURS hours (1, 6, 24 or 72; default 24). Runs
 * SELECTs only inside a READ ONLY transaction and refuses to run unless APP_ENV=test. It never
 * selects an address, subject, to_snapshot or vars, only counts, template names and statuses, and
 * a masked, shortened last_error.
 */
async function main(): Promise<void> {
  if (process.env.APP_ENV !== "test")
    throw new Error("email-outbox-report runs only with APP_ENV=test");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const hours = parseHours(process.env.HOURS);

  const client = new pg.Client(buildPgConnectionConfig(url));
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query("SET TRANSACTION READ ONLY");
    const window = "created_at >= now() - make_interval(hours => $1::int)";

    const groups = await client.query<OutboxGroup>(
      `select template, status, category, stream, count(*)::int as count
         from email_outbox where ${window}
        group by template, status, category, stream
        order by template, status, category, stream`,
      [hours],
    );
    const unsent = await client.query<{
      template: string;
      status: string;
      attempts: number;
      age_minutes: number;
      created_at: Date;
      last_error: string | null;
    }>(
      `select template, status, attempts,
              floor(extract(epoch from (now() - created_at)) / 60)::int as age_minutes,
              created_at, left(last_error, 400) as last_error
         from email_outbox where ${window} and status <> 'sent'
        order by created_at desc limit 50`,
      [hours],
    );
    const stuck = await client.query<{ n: number; oldest: number | null }>(
      `select count(*)::int as n,
              max(floor(extract(epoch from (now() - created_at)) / 60))::int as oldest
         from email_outbox
        where ${window} and status = 'sending'
          and created_at < now() - make_interval(mins => ${STUCK_AFTER_MINUTES})`,
      [hours],
    );
    const withId = await client.query<{ n: number }>(
      `select count(*)::int as n from email_outbox where ${window} and message_id is not null`,
      [hours],
    );
    const suppression = await client.query<ReasonCount>(
      "select reason, count(*)::int as count from email_suppression group by reason order by reason",
    );
    const overlap = await client.query<ReasonCount>(
      `select s.reason, count(*)::int as count
         from email_outbox o join email_suppression s on s.email_hash = o.to_email_hash
        where o.${window}
        group by s.reason order by s.reason`,
      [hours],
    );
    await client.query("ROLLBACK");

    const data: ReportData = {
      hours,
      generatedAt: new Date(),
      groups: groups.rows,
      unsent: unsent.rows.map(
        (r): UnsentRow => ({
          template: r.template,
          status: r.status,
          attempts: r.attempts,
          ageMinutes: r.age_minutes,
          createdAt: r.created_at,
          lastError: r.last_error,
        }),
      ),
      stuckSending: { count: stuck.rows[0]?.n ?? 0, oldestMinutes: stuck.rows[0]?.oldest ?? 0 },
      rowsWithProviderId: withId.rows[0]?.n ?? 0,
      suppressionByReason: suppression.rows,
      windowOnSuppressionList: overlap.rows,
    };
    const markdown = renderReport(data);
    console.log(markdown);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  // Only the message: a driver error can carry connection details.
  console.error(error instanceof Error ? error.message : "email-outbox-report failed");
  process.exit(1);
});
