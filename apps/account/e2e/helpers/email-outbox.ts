import pg from "pg";

/**
 * The test mail capture for the Account stack: no mail is delivered, so the email queue's own
 * table holds what would have been sent. A journey reads the link from the row for the address it
 * made, so no real inbox is ever involved. Needs `DATABASE_URL`, like the throwaway person.
 */

export type QueuedEmail = { template: string; to: string; vars: Record<string, unknown> };

async function withDb<T>(run: (db: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required to read the queued emails");
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

/** Waits for a row without a fixed sleep: it ends the moment the email is queued. */
async function untilQueued(
  to: string,
  template: string,
  after: Date,
  timeoutMs: number,
): Promise<QueuedEmail | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = await withDb(async (db) => {
      const row = await db.query<{ template: string; to_snapshot: string; vars: unknown }>(
        `select template, to_snapshot, vars
           from email_outbox
          where lower(to_snapshot) = lower($1) and template = $2 and created_at >= $3
          order by created_at desc
          limit 1`,
        [to, template, after],
      );
      const first = row.rows[0];
      return first
        ? {
            template: first.template,
            to: first.to_snapshot,
            vars: first.vars as QueuedEmail["vars"],
          }
        : null;
    });
    if (found) return found;
    if (Date.now() > deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/**
 * The newest `template` email queued for `to` since `after`. Throws when none arrives in time, so
 * a missing email fails the journey with its name rather than at a later step.
 */
export async function queuedEmail(
  to: string,
  template: string,
  { after, timeoutMs = 30_000 }: { after: Date; timeoutMs?: number },
): Promise<QueuedEmail> {
  const found = await untilQueued(to, template, after, timeoutMs);
  if (!found) throw new Error(`No "${template}" email was queued for ${to}`);
  return found;
}

/** How many `template` emails were queued for `to` since `after`. */
export async function queuedEmailCount(to: string, template: string, after: Date): Promise<number> {
  return withDb(async (db) => {
    const row = await db.query<{ n: string }>(
      `select count(*) as n from email_outbox
        where lower(to_snapshot) = lower($1) and template = $2 and created_at >= $3`,
      [to, template, after],
    );
    return Number(row.rows[0]?.n ?? 0);
  });
}

/** True when no `template` email was queued for `to` since `after` (for the no-leak checks). */
export async function noEmailQueued(to: string, template: string, after: Date): Promise<boolean> {
  return withDb(async (db) => {
    const row = await db.query(
      `select 1 from email_outbox
        where lower(to_snapshot) = lower($1) and template = $2 and created_at >= $3 limit 1`,
      [to, template, after],
    );
    return row.rowCount === 0;
  });
}

/**
 * A link's path and query without its host: a link is built for the product's real address, so a
 * journey opens it on the stack under test instead.
 */
export function onThisStack(link: string): string {
  const url = new URL(link);
  return `${url.pathname}${url.search}`;
}

/** The link a queued email carries, under the variable the template names it by. */
export function linkOf(email: QueuedEmail, key: string): string {
  const link = email.vars[key];
  if (typeof link !== "string" || link.length === 0) {
    throw new Error(`The "${email.template}" email has no ${key} link`);
  }
  return link;
}
