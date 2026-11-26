import { randomBytes } from "node:crypto";
import pg from "pg";
import type { AccountCredentials } from "./account-e2e";

/**
 * A person made for one journey, on the throwaway stack only.
 *
 * Journeys that turn on two-step, request deletion or change settings must not do it to a seeded
 * account other specs share. This signs a new person up through the sign-in service's own sign-up
 * route and, afterwards, removes the rows it made. Bid's profile for them is made by the worker,
 * which the Account stack does not run, so nothing here depends on it. It needs `DATABASE_URL` (the database
 * the stack runs on) and refuses to run without it, so it never touches the shared test
 * environment, which has no such variable in a spec run.
 */

const authBase = (process.env.AUTH_BASE_URL ?? "http://localhost:3003").replace(/\/+$/, "");
const PASSWORD = process.env.ACCOUNT_E2E_THROWAWAY_PASSWORD ?? "Throwaway-Pass-2026!";

export type ThrowawayPerson = AccountCredentials & { id: string };

export const throwawaySkipReason: string | null = process.env.DATABASE_URL
  ? null
  : "Set DATABASE_URL to the stack's database: this journey makes and removes its own person.";

async function withDb<T>(run: (db: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error(throwawaySkipReason ?? "DATABASE_URL is required");
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

/** Polls a database condition without a fixed sleep: it ends the moment the row is there. */
async function untilFound<T>(read: () => Promise<T | null>, what: string): Promise<T> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const found = await read();
    if (found !== null) return found;
    if (Date.now() > deadline) throw new Error(`${what} did not appear within 60 seconds`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

export async function createThrowawayPerson(label: string): Promise<ThrowawayPerson> {
  const email = `e2e-${label}-${randomBytes(4).toString("hex")}@example.test`;
  const response = await fetch(`${authBase}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: authBase },
    body: JSON.stringify({ email, password: PASSWORD, name: `Test Person ${label}` }),
  });
  if (!response.ok) {
    throw new Error(`sign-up for the throwaway person failed (${response.status})`);
  }
  return withDb(async (db) => {
    const id = await untilFound(async () => {
      const row = await db.query<{ id: string }>(
        'select id from public."user" where lower(email) = $1',
        [email],
      );
      return row.rows[0]?.id ?? null;
    }, "the throwaway person");
    return { id, email, password: PASSWORD };
  });
}

export async function removeThrowawayPerson(person: ThrowawayPerson): Promise<void> {
  await withDb(async (db) => {
    await db.query("begin");
    try {
      await db.query("delete from public.legal_entity where created_by_user_id = $1", [person.id]);
      await db.query(
        "delete from public.bid_identity_directory where subject_id = $1 or merged_into_subject_id = $1",
        [person.id],
      );
      await db.query('delete from public."user" where id = $1', [person.id]);
      await db.query("commit");
    } catch (error) {
      await db.query("rollback");
      throw error;
    }
  });
}
