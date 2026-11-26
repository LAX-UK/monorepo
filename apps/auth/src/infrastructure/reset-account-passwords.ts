import type { IdentityDatabase } from "@auction/identity-db";
import {
  account,
  identityAccessMarker,
  oauthAccessToken,
  passkey,
  session,
  twoFactor,
  user,
} from "@auction/identity-db/schema";
import { and, count, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { IIdentityCredentialRepository } from "../services/identity-operations.ports.js";

/**
 * What a password reset leaves in place, per the accounts it covered. A password change does not
 * remove any of these, so someone who held the old password could have added them. Counts only.
 */
export type ExtraAccessCounts = {
  passkeys: number;
  twoStepSetups: number;
  linkedSocialAccounts: number;
  staffAccessMarkers: number;
};

export type AccountPasswordResetCounts = {
  /** Emails that have an account on this database. */
  found: number;
  /** Emails with no account on this database. */
  notFound: number;
  /** Found accounts with no email and password sign-in (nothing to reset). */
  withoutPassword: number;
  /** Passwords set to the new value (or that would be, on a dry run). */
  passwordsUpdated: number;
  /** Identity sign-ins (browser sessions) ended, or that would be. */
  sessionsEnded: number;
  /** Refresh tokens ended, or that would be. */
  tokensEnded: number;
  extraAccess: ExtraAccessCounts;
};

export type AccountPasswordResetInput = {
  emails: readonly string[];
  /** The new value. Never logged or returned. */
  password: string;
  dryRun: boolean;
};

export type AccountPasswordResetPorts = {
  db: IdentityDatabase;
  credentials: Pick<IIdentityCredentialRepository, "findCredential" | "updatePassword">;
  /**
   * Ends every sign-in the person has (identity sessions, relying-party sessions with a
   * back-channel logout to each app) and records the credential change: the issuer's own
   * password-reset revoker.
   */
  endSignIns: (userId: string) => Promise<number>;
  hashPassword: (password: string) => Promise<string>;
  now?: () => Date;
};

/**
 * Identity maintenance: sets the email and password sign-in of the named accounts that exist to
 * one new value and ends their sign-ins the way the issuer does after a password reset. It
 * composes the issuer's own pieces instead of writing identity tables itself. Accounts are
 * matched by lower-cased email; only those that exist are touched. A dry run reads and counts,
 * and writes nothing. The command is idempotent: a rerun sets the same value and ends whatever
 * sign-ins were made since.
 */
export class AccountPasswordResetCommand {
  constructor(private readonly ports: AccountPasswordResetPorts) {}

  async run(input: AccountPasswordResetInput): Promise<AccountPasswordResetCounts> {
    const { db } = this.ports;
    const emails = [...new Set(input.emails.map((email) => email.toLowerCase()))];
    const users = await db
      .select({ id: user.id })
      .from(user)
      .where(inArray(sql`lower(${user.email})`, emails));
    const ids = users.map((row) => row.id);
    const counts: AccountPasswordResetCounts = {
      found: ids.length,
      notFound: emails.length - ids.length,
      withoutPassword: 0,
      passwordsUpdated: 0,
      sessionsEnded: 0,
      tokensEnded: 0,
      extraAccess: await this.countExtraAccess(ids),
    };
    if (ids.length === 0) return counts;

    const credentials = await this.findCredentials(ids);
    counts.passwordsUpdated = credentials.length;
    counts.withoutPassword = ids.length - credentials.length;

    if (input.dryRun) {
      counts.sessionsEnded = await this.countRows(session, inArray(session.userId, ids));
      counts.tokensEnded = await this.countRows(
        oauthAccessToken,
        inArray(oauthAccessToken.userId, ids),
      );
      return counts;
    }

    const passwordHash = await this.ports.hashPassword(input.password);
    const now = (this.ports.now ?? (() => new Date()))();
    for (const credential of credentials) {
      await db.transaction((transaction) =>
        this.ports.credentials.updatePassword(transaction, {
          credentialId: credential.id,
          subjectId: credential.subjectId,
          passwordHash,
          now,
        }),
      );
    }
    for (const id of ids) counts.sessionsEnded += await this.ports.endSignIns(id);
    const tokens = await db
      .delete(oauthAccessToken)
      .where(inArray(oauthAccessToken.userId, ids))
      .returning({ id: oauthAccessToken.id });
    counts.tokensEnded = tokens.length;
    return counts;
  }

  private async findCredentials(ids: string[]): Promise<{ id: string; subjectId: string }[]> {
    const found = await Promise.all(
      ids.map(async (subjectId) => {
        const credential = await this.ports.credentials.findCredential(subjectId);
        return credential ? { id: credential.id, subjectId } : null;
      }),
    );
    return found.filter((row): row is { id: string; subjectId: string } => row !== null);
  }

  private async countExtraAccess(ids: string[]): Promise<ExtraAccessCounts> {
    if (ids.length === 0) {
      return { passkeys: 0, twoStepSetups: 0, linkedSocialAccounts: 0, staffAccessMarkers: 0 };
    }
    const [passkeys, twoStepSetups, linkedSocialAccounts, staffAccessMarkers] = await Promise.all([
      this.countRows(passkey, inArray(passkey.userId, ids)),
      this.countRows(twoFactor, inArray(twoFactor.userId, ids)),
      this.countRows(
        account,
        and(inArray(account.userId, ids), ne(account.providerId, "credential")),
      ),
      this.countRows(
        identityAccessMarker,
        and(
          inArray(identityAccessMarker.subjectId, ids),
          isNotNull(identityAccessMarker.product),
          eq(identityAccessMarker.kind, "staff"),
        ),
      ),
    ]);
    return { passkeys, twoStepSetups, linkedSocialAccounts, staffAccessMarkers };
  }

  private async countRows(table: PgTable, where: SQL | undefined): Promise<number> {
    const [row] = await this.ports.db.select({ total: count() }).from(table).where(where);
    return row?.total ?? 0;
  }
}
