import { createIdentityDb } from "@auction/identity-db";
import {
  account,
  identityLifecycleOutbox,
  oauthAccessToken,
  oauthApplication,
  oidcBackchannelLogoutDelivery,
  oidcRpSession,
  passkey,
  session,
  user,
} from "@auction/identity-db/schema";
import { hashPassword, verifyPassword } from "@better-auth/utils/password";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAccountPasswordResetCommand } from "../container/create-account-password-reset-command.js";

const DATABASE_URL = process.env.DATABASE_URL;
const NOW = new Date("2026-11-25T10:00:00.000Z");
const CLIENT_ID = "password-reset-client";
const SEEDED = { id: "password-reset-seeded", email: "Password-Reset-Seeded@lax.bid" };
const OTHER = { id: "password-reset-other", email: "password-reset-other@lax.bid" };
const OLD_PASSWORD = "an-old-shared-password";
const NEW_PASSWORD = "a-new-strong-seed-password";
const IDS = [SEEDED.id, OTHER.id];

describe.skipIf(!DATABASE_URL)("seeded account password reset", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;

  async function clearState(): Promise<void> {
    if (!db) return;
    await db
      .delete(oidcBackchannelLogoutDelivery)
      .where(eq(oidcBackchannelLogoutDelivery.clientId, CLIENT_ID));
    await db.delete(oauthApplication).where(eq(oauthApplication.clientId, CLIENT_ID));
    await db
      .delete(identityLifecycleOutbox)
      .where(inArray(identityLifecycleOutbox.aggregateId, IDS));
    await db.delete(user).where(inArray(user.id, IDS));
  }

  async function seed(): Promise<void> {
    if (!db) return;
    const oldHash = await hashPassword(OLD_PASSWORD);
    await db.insert(user).values(
      [SEEDED, OTHER].map((row) => ({
        id: row.id,
        name: row.id,
        email: row.email,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    await db.insert(account).values(
      [SEEDED, OTHER].map((row) => ({
        id: `${row.id}-credential`,
        accountId: row.id,
        providerId: "credential",
        userId: row.id,
        password: oldHash,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    await db.insert(oauthApplication).values({
      id: "password-reset-application",
      name: "Password reset client",
      clientId: CLIENT_ID,
      redirectUrls: "https://client.example.test/callback",
      type: "web",
      backchannelLogoutUri: "https://client.example.test/backchannel-logout",
      createdAt: NOW,
      updatedAt: NOW,
    });
    for (const row of [SEEDED, OTHER]) {
      await db.insert(session).values({
        id: `${row.id}-session`,
        token: `${row.id}-token`,
        userId: row.id,
        expiresAt: new Date(NOW.getTime() + 3_600_000),
        createdAt: NOW,
        updatedAt: NOW,
      });
      await db.insert(oidcRpSession).values({
        clientId: CLIENT_ID,
        subjectId: row.id,
        sid: `${row.id}-sid`,
        identitySessionId: `${row.id}-session`,
        createdAt: NOW,
        updatedAt: NOW,
        lastSeenAt: NOW,
      });
      await db.insert(oauthAccessToken).values({
        id: `${row.id}-grant`,
        accessToken: `${row.id}-access`,
        refreshToken: `${row.id}-refresh`,
        accessTokenExpiresAt: new Date(NOW.getTime() + 900_000),
        refreshTokenExpiresAt: new Date(NOW.getTime() + 86_400_000),
        clientId: CLIENT_ID,
        userId: row.id,
        scopes: "openid",
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    await db.insert(passkey).values({
      id: "password-reset-seeded-passkey",
      userId: SEEDED.id,
      publicKey: "key",
      credentialId: "password-reset-seeded-credential",
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
      createdAt: NOW,
    });
  }

  async function passwordOf(userId: string): Promise<string | null> {
    if (!db) return null;
    const [row] = await db
      .select({ password: account.password })
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
    return row?.password ?? null;
  }

  beforeEach(async () => {
    await clearState();
    await seed();
  });
  afterAll(clearState);

  it("sets the new password, ends every sign-in and queues the logouts, for seeded emails only", async () => {
    if (!db) return;
    const counts = await createAccountPasswordResetCommand(db).run({
      emails: [SEEDED.email, "missing@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });

    expect(counts).toMatchObject({
      found: 1,
      notFound: 1,
      passwordsUpdated: 1,
      sessionsEnded: 1,
      tokensEnded: 1,
      extraAccess: { passkeys: 1 },
    });
    const seededHash = await passwordOf(SEEDED.id);
    expect(seededHash && (await verifyPassword(seededHash, NEW_PASSWORD))).toBe(true);
    expect(seededHash && (await verifyPassword(seededHash, OLD_PASSWORD))).toBe(false);
    const otherHash = await passwordOf(OTHER.id);
    expect(otherHash && (await verifyPassword(otherHash, OLD_PASSWORD))).toBe(true);

    expect(await db.select().from(session).where(eq(session.userId, SEEDED.id))).toHaveLength(0);
    expect(await db.select().from(session).where(eq(session.userId, OTHER.id))).toHaveLength(1);
    expect(
      await db.select().from(oauthAccessToken).where(eq(oauthAccessToken.userId, SEEDED.id)),
    ).toHaveLength(0);

    const rpSessions = await db
      .select({ subjectId: oidcRpSession.subjectId, revokedAt: oidcRpSession.revokedAt })
      .from(oidcRpSession)
      .where(eq(oidcRpSession.clientId, CLIENT_ID));
    expect(rpSessions.find((row) => row.subjectId === SEEDED.id)?.revokedAt).not.toBeNull();
    expect(rpSessions.find((row) => row.subjectId === OTHER.id)?.revokedAt).toBeNull();

    const deliveries = await db
      .select({
        subjectId: oidcBackchannelLogoutDelivery.subjectId,
        status: oidcBackchannelLogoutDelivery.status,
      })
      .from(oidcBackchannelLogoutDelivery)
      .where(eq(oidcBackchannelLogoutDelivery.clientId, CLIENT_ID));
    expect(deliveries).toEqual([{ subjectId: SEEDED.id, status: "pending" }]);

    const events = await db
      .select({ aggregateId: identityLifecycleOutbox.aggregateId })
      .from(identityLifecycleOutbox)
      .where(eq(identityLifecycleOutbox.eventType, "user.credential_changed"));
    expect(events.map((row) => row.aggregateId)).toContain(SEEDED.id);
    expect(events.map((row) => row.aggregateId)).not.toContain(OTHER.id);
  });

  it("writes nothing on a dry run and reports what it would do", async () => {
    if (!db) return;
    const before = await passwordOf(SEEDED.id);
    const counts = await createAccountPasswordResetCommand(db).run({
      emails: [SEEDED.email],
      password: NEW_PASSWORD,
      dryRun: true,
    });

    expect(counts).toMatchObject({
      found: 1,
      passwordsUpdated: 1,
      sessionsEnded: 1,
      tokensEnded: 1,
      extraAccess: {
        passkeys: 1,
        twoStepSetups: 0,
        linkedSocialAccounts: 0,
        staffAccessMarkers: 0,
      },
    });
    expect(await passwordOf(SEEDED.id)).toBe(before);
    expect(await db.select().from(session).where(eq(session.userId, SEEDED.id))).toHaveLength(1);
    const [rp] = await db
      .select({ revokedAt: oidcRpSession.revokedAt })
      .from(oidcRpSession)
      .where(eq(oidcRpSession.subjectId, SEEDED.id));
    expect(rp?.revokedAt).toBeNull();
    expect(
      await db
        .select()
        .from(oidcBackchannelLogoutDelivery)
        .where(eq(oidcBackchannelLogoutDelivery.clientId, CLIENT_ID)),
    ).toHaveLength(0);
  });
});
