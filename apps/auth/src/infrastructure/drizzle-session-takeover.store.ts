import type { IdentityDatabase } from "@auction/identity-db";
import {
  oauthAccessToken,
  oidcRpSession,
  session,
  sessionLineage,
} from "@auction/identity-db/schema";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type {
  NewSession,
  SessionSnapshot,
  SessionTakeoverStore,
  TakeoverWrite,
} from "../services/session-takeover.service.js";
import { clampedExpiresAt, sessionIsLive } from "./session-lifetime.sql.js";

export class DrizzleSessionTakeoverStore implements SessionTakeoverStore {
  constructor(private readonly db: IdentityDatabase) {}

  async findSession(sessionId: string): Promise<NewSession | null> {
    const [row] = await this.db
      .select({ id: session.id, userId: session.userId, createdAt: session.createdAt })
      .from(session)
      .where(eq(session.id, sessionId))
      .limit(1);
    return row ?? null;
  }

  async snapshot(sessionId: string): Promise<SessionSnapshot | null> {
    const [row] = await this.db
      .select({
        id: session.id,
        userId: session.userId,
        createdAt: session.createdAt,
        signedInAt: session.signedInAt,
      })
      .from(session)
      .where(eq(session.id, sessionId))
      .limit(1);
    if (!row) return null;
    const [snapshot] = await this.withLineage([row]);
    return snapshot ?? null;
  }

  async findLive(input: {
    userId: string;
    previousSessionId: string | null;
    deviceHash: string | null;
    excludeId: string;
    now: Date;
  }): Promise<SessionSnapshot[]> {
    // The same person's records count only while they are still signed in: one that is over its
    // idle or absolute limit but not yet swept is neither carried (its `signed_in_at` would end the
    // new sign-in on arrival), nor renewed, nor are its earlier ids and product sessions re-bound.
    // Another person's record named by this request's own session cookie is ended with a
    // back-channel logout whatever state it is in: it is still that person's sign-in in this browser.
    const matches = [
      input.previousSessionId
        ? or(
            and(eq(session.id, input.previousSessionId), ne(session.userId, input.userId)),
            and(
              eq(session.id, input.previousSessionId),
              eq(session.userId, input.userId),
              sessionIsLive(input.now),
            ),
          )
        : undefined,
      input.deviceHash
        ? and(
            eq(session.deviceHash, input.deviceHash),
            eq(session.userId, input.userId),
            sessionIsLive(input.now),
          )
        : undefined,
    ].filter((match) => match !== undefined);
    if (matches.length === 0) return [];
    const rows = await this.db
      .select({
        id: session.id,
        userId: session.userId,
        createdAt: session.createdAt,
        signedInAt: session.signedInAt,
      })
      .from(session)
      .where(and(ne(session.id, input.excludeId), or(...matches)));
    return this.withLineage(rows);
  }

  /** The records as snapshots, each with the earlier ids it stands for. */
  private async withLineage(
    rows: { id: string; userId: string; createdAt: Date; signedInAt: Date | null }[],
  ): Promise<SessionSnapshot[]> {
    if (rows.length === 0) return [];
    const lineage = await this.db
      .select({
        previousSid: sessionLineage.previousSid,
        sessionId: sessionLineage.sessionId,
        createdAt: sessionLineage.createdAt,
      })
      .from(sessionLineage)
      .where(
        inArray(
          sessionLineage.sessionId,
          rows.map((row) => row.id),
        ),
      );
    return rows.map((row) => {
      const own = lineage.filter((entry) => entry.sessionId === row.id);
      return {
        id: row.id,
        userId: row.userId,
        signedInAt: row.signedInAt ?? row.createdAt,
        previousSids: own.map((entry) => entry.previousSid),
        previousCreatedAt: Object.fromEntries(
          own.map((entry) => [entry.previousSid, entry.createdAt]),
        ),
      };
    });
  }

  async replace(write: TakeoverWrite): Promise<void> {
    const replacedIds = write.sameSubject.map((old) => old.id);
    const endedIds = write.otherSubject.map((old) => old.id);
    await this.db.transaction(async (tx) => {
      // Locked in id order, the same order the cap takes a person's records in, so a sign-in and
      // a cap check of the same person queue up instead of deadlocking.
      await tx
        .select({ id: session.id })
        .from(session)
        .where(inArray(session.id, [...replacedIds, ...endedIds, write.newSessionId]))
        .orderBy(asc(session.id))
        .for("update");
      if (replacedIds.length > 0) {
        // Names the old records already stood for now point at the new one, and the products
        // that signed in through an old record are re-bound to it before the old row goes (its
        // foreign key would otherwise clear them).
        await tx
          .update(sessionLineage)
          .set({ sessionId: write.newSessionId })
          .where(inArray(sessionLineage.sessionId, replacedIds));
        // A record the sign-in library already deleted took its own earlier names with it (they
        // go with the row), so they are written again from what the caller read beforehand.
        const names = write.sameSubject.flatMap((old) => [old.id, ...old.previousSids]);
        // An earlier name keeps the age it had, so the cap drops the oldest and never a recent one.
        const nameCreatedAt = (name: string) =>
          write.sameSubject.find((old) => old.previousCreatedAt?.[name])?.previousCreatedAt?.[
            name
          ] ?? write.now;
        await tx
          .insert(sessionLineage)
          .values(
            names.map((previousSid) => ({
              previousSid,
              sessionId: write.newSessionId,
              userId: write.userId,
              createdAt: nameCreatedAt(previousSid),
            })),
          )
          .onConflictDoUpdate({
            target: sessionLineage.previousSid,
            set: { sessionId: write.newSessionId, userId: write.userId },
          });
        // Products whose binding was already cleared by that deletion are found by the names
        // they signed in under.
        await tx
          .update(oidcRpSession)
          .set({ identitySessionId: write.newSessionId })
          .where(
            or(
              inArray(oidcRpSession.identitySessionId, replacedIds),
              and(
                isNull(oidcRpSession.identitySessionId),
                eq(oidcRpSession.subjectId, write.userId),
                inArray(oidcRpSession.sid, names),
              ),
            ),
          );
      }
      const gone = [...replacedIds, ...endedIds];
      if (gone.length > 0) await tx.delete(session).where(inArray(session.id, gone));
      await tx
        .update(session)
        .set({
          deviceHash: write.deviceHash,
          signedInAt: write.signedInAt,
          lastSeenAt: write.now,
          country: write.country,
          // The carried first sign-in time shortens the record's life: it never outlives the
          // person's absolute limit, so the issuer's own expiry check enforces it.
          expiresAt: clampedExpiresAt(sql`${session.expiresAt}`, write.signedInAt, write.now),
        })
        .where(eq(session.id, write.newSessionId));
      const evicted = (
        await tx
          .select({ previousSid: sessionLineage.previousSid })
          .from(sessionLineage)
          .where(eq(sessionLineage.sessionId, write.newSessionId))
          .orderBy(desc(sessionLineage.createdAt), desc(sessionLineage.previousSid))
          .offset(write.maxLineage)
      ).map((row) => row.previousSid);
      if (evicted.length === 0) return;
      // Tokens issued under a name that falls off the list move to the record itself, so a
      // sign-out of the record still finds them and their refresh still resolves to it.
      await tx
        .update(oauthAccessToken)
        .set({ sid: write.newSessionId })
        .where(
          and(eq(oauthAccessToken.userId, write.userId), inArray(oauthAccessToken.sid, evicted)),
        );
      await tx
        .delete(sessionLineage)
        .where(
          and(
            eq(sessionLineage.sessionId, write.newSessionId),
            inArray(sessionLineage.previousSid, evicted),
          ),
        );
    });
  }
}
