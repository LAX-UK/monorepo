import { hashPassword } from "@better-auth/utils/password";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as schema from "../../schema/index.js";
import type { Db } from "../demo/demo-topup-seed.js";

export type ResetSeededPasswordsCounts = {
  /** Seeded emails that have a user on this database. */
  found: number;
  /** Seeded emails with no user on this database. */
  notFound: number;
  /** Found users that have no email and password sign-in (nothing to reset). */
  withoutPassword: number;
  /** Passwords set to the new value (or that would be, on a dry run). */
  passwordsUpdated: number;
  /** Identity sign-ins (browser sessions) ended. */
  sessionsEnded: number;
  /** Relying-party tokens (Bid, Shop, Art sign-ins) ended. */
  tokensEnded: number;
};

export type ResetSeededPasswordsOptions = {
  /** The seeded emails to look for; only users that exist and match are touched. */
  emails: readonly string[];
  /** The new value, picked by the seed target guard. Never logged or returned. */
  password: string;
  dryRun: boolean;
};

/**
 * Sets the email and password sign-in of each seeded account that exists to `password` (hashed
 * the way the identity service and the seeds hash it) and ends its sign-ins, the same things a
 * password change does: identity sessions, relying-party tokens and the Shop's own sessions.
 * Everything happens in one transaction, so a failure leaves nothing half done. A dry run reads
 * and counts, and writes nothing. Returns counts only.
 */
export async function resetSeededPasswords(
  db: Db,
  options: ResetSeededPasswordsOptions,
): Promise<ResetSeededPasswordsCounts> {
  const emails = [...new Set(options.emails.map((email) => email.toLowerCase()))];
  const passwordHash = options.dryRun ? "" : await hashPassword(options.password);
  return db.transaction(async (tx) => {
    const users = await tx
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(inArray(sql`lower(${schema.user.email})`, emails));
    const ids = users.map((row) => row.id);
    const counts: ResetSeededPasswordsCounts = {
      found: ids.length,
      notFound: emails.length - ids.length,
      withoutPassword: 0,
      passwordsUpdated: 0,
      sessionsEnded: 0,
      tokensEnded: 0,
    };
    if (ids.length === 0) return counts;

    const credential = and(
      inArray(schema.account.userId, ids),
      eq(schema.account.providerId, "credential"),
    );
    const credentials = await tx
      .select({ userId: schema.account.userId })
      .from(schema.account)
      .where(credential);
    counts.passwordsUpdated = credentials.length;
    counts.withoutPassword = ids.length - new Set(credentials.map((row) => row.userId)).size;

    if (options.dryRun) {
      const [sessions] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(schema.session)
        .where(inArray(schema.session.userId, ids));
      const [tokens] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(schema.oauthAccessToken)
        .where(inArray(schema.oauthAccessToken.userId, ids));
      counts.sessionsEnded = sessions?.total ?? 0;
      counts.tokensEnded = tokens?.total ?? 0;
      return counts;
    }

    const now = new Date();
    await tx
      .update(schema.account)
      .set({ password: passwordHash, updatedAt: now })
      .where(credential);
    const sessions = await tx
      .delete(schema.session)
      .where(inArray(schema.session.userId, ids))
      .returning({ id: schema.session.id });
    const tokens = await tx
      .delete(schema.oauthAccessToken)
      .where(inArray(schema.oauthAccessToken.userId, ids))
      .returning({ id: schema.oauthAccessToken.id });
    await tx
      .update(schema.shopIdentitySession)
      .set({ invalidatedAt: now, updatedAt: now })
      .where(
        and(
          inArray(schema.shopIdentitySession.subjectId, ids),
          isNull(schema.shopIdentitySession.invalidatedAt),
        ),
      );
    counts.sessionsEnded = sessions.length;
    counts.tokensEnded = tokens.length;
    return counts;
  });
}
