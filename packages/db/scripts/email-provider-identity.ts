import { appendFileSync } from "node:fs";
import pg from "pg";
import {
  LOOKBACK_HOURS,
  MAX_MESSAGES,
  type SentMessage,
  collectIdentity,
  isFailure,
  renderIdentityReport,
} from "../src/scripts/email-provider-identity-format.js";
import { buildPgConnectionConfig } from "../src/ssl.js";

/**
 * Read-only. Takes the Postmark message ids of the most recent sent emails from the test database
 * (id and created time only, READ ONLY transaction) and asks Postmark, with the GitHub secret's
 * token, whether each one is on that server. GET calls only. Refuses to run unless APP_ENV=test.
 * Never prints the token, an address, a subject or a message body.
 */
async function loadRecentSent(url: string): Promise<SentMessage[]> {
  const client = new pg.Client(buildPgConnectionConfig(url));
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET TRANSACTION READ ONLY");
    const result = await client.query(
      `select message_id, created_at from email_outbox
        where status = 'sent' and message_id is not null
          and created_at >= now() - make_interval(hours => $1::int)
        order by created_at desc limit $2::int`,
      [LOOKBACK_HOURS, MAX_MESSAGES],
    );
    await client.query("ROLLBACK");
    return result.rows.map((r) => ({
      messageId: String(r.message_id),
      createdAt: r.created_at as Date,
    }));
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  if (process.env.APP_ENV !== "test") throw new Error("Refusing to run: APP_ENV must be test");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const token = process.env.POSTMARK_SERVER_TOKEN;
  if (!token) throw new Error("POSTMARK_SERVER_TOKEN is not set");
  const data = await collectIdentity(token, await loadRecentSent(url));
  const report = renderIdentityReport(data);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (isFailure(data)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  // Print the message only: a driver error object can carry connection details.
  console.error(error instanceof Error ? error.message : "email provider identity failed");
  process.exit(1);
});
