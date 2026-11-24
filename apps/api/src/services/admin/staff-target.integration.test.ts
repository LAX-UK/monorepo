import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bidIdentityDirectory, laxStaffRoleDirectory } from "@auction/db/schema";
import {
  DrizzleAdminUserReader,
  DrizzleLaxAdminRolesRepository,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AdminStaffEmailChangeService } from "./admin-staff-email-change.service.js";
import { AdminTwoFactorResetService } from "./admin-two-factor-reset.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const ADMIN = { userId: "actor-admin", role: "staff", staffRoles: ["administrator"] } as const;
const SUPPORT = {
  userId: "actor-support",
  role: "staff",
  staffRoles: ["client_services"],
} as const;
const REASON = "Lost the phone and the backup codes; identity checked on a call.";

/**
 * With the real user reader and the real LAX Admin role directory (no mocks of either): an account
 * that holds only a LAX Admin role reads as a client to Bid, and client services must still be
 * refused for it. Identity and the audit log are stand-ins, so the tests can see them untouched.
 */
describe.skipIf(!HAS_DB)("sign-in protection for LAX Admin staff (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const run = randomUUID().slice(0, 8);
  const laxOnly = `lax-only-${run}`;
  const unknownRole = `lax-unknown-${run}`;
  const ended = `lax-ended-${run}`;
  const plain = `plain-client-${run}`;
  const subjects = [laxOnly, unknownRole, ended, plain];
  const day = 86_400_000;

  const identity = {
    resetTwoFactor: vi.fn().mockResolvedValue(undefined),
    startStaffAssistedEmailChange: vi.fn().mockResolvedValue({ pendingEmail: "n@example.test" }),
    cancelStaffAssistedEmailChange: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { publish: vi.fn().mockResolvedValue(undefined) };
  const users = new DrizzleAdminUserReader(db);
  const laxAdminRoles = new DrizzleLaxAdminRolesRepository(db);
  const reset = new AdminTwoFactorResetService({ identity, users, laxAdminRoles, audit });
  const emailChange = new AdminStaffEmailChangeService({
    identity,
    users,
    laxAdminRoles,
    kyc: { listSessionsForUser: vi.fn().mockResolvedValue([]) },
    audit,
  });
  const ID_BODY = {
    newEmail: "n@example.test",
    reason: REASON,
    proof: { kind: "id_check", reference: "IDV-1" },
  } as const;

  async function cleanup() {
    await db
      .delete(laxStaffRoleDirectory)
      .where(inArray(laxStaffRoleDirectory.subjectId, subjects));
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, subjects));
  }

  beforeAll(async () => {
    await cleanup();
    const t = new Date();
    await db.insert(bidIdentityDirectory).values(
      subjects.map((subjectId) => ({
        subjectId,
        email: `${subjectId}@integration.test`,
        name: subjectId,
        emailVerified: true,
        identityCreatedAt: t,
        replicatedAt: t,
      })),
    );
    const row = (subjectId: string, role: string, endsAt: Date | null) => ({
      assignmentId: randomUUID(),
      subjectId,
      product: "shop" as const,
      role,
      startsAt: new Date(t.getTime() - day),
      endsAt,
      grantedAt: t,
    });
    await db
      .insert(laxStaffRoleDirectory)
      .values([
        row(laxOnly, "broker", null),
        row(unknownRole, "role_added_after_this_release", null),
        row(ended, "broker", new Date(t.getTime() - 1_000)),
      ]);
  });

  afterAll(cleanup);

  it("reads a LAX-Admin-only account as a client to Bid", async () => {
    expect((await users.getById(laxOnly))?.role).toBe("client");
  });

  it.each([
    ["holds only a LAX Admin role", () => laxOnly],
    ["holds a LAX Admin role this release does not know", () => unknownRole],
  ])("refuses client services for an account that %s", async (_label, subject) => {
    const target = subject();
    identity.resetTwoFactor.mockClear();
    identity.startStaffAssistedEmailChange.mockClear();
    audit.publish.mockClear();

    expect((await reset.reset(SUPPORT, target, REASON))._unsafeUnwrapErr().status).toBe(403);
    expect((await emailChange.change(SUPPORT, target, ID_BODY))._unsafeUnwrapErr().status).toBe(
      403,
    );
    expect(
      (await emailChange.cancel(SUPPORT, target, { reason: REASON }))._unsafeUnwrapErr().status,
    ).toBe(403);
    expect((await emailChange.kycRecord(SUPPORT, target))._unsafeUnwrapErr().status).toBe(403);
    expect(identity.resetTwoFactor).not.toHaveBeenCalled();
    expect(identity.startStaffAssistedEmailChange).not.toHaveBeenCalled();
    expect(audit.publish).not.toHaveBeenCalled();
  });

  it("lets an administrator reset and change such an account", async () => {
    expect((await reset.reset(ADMIN, laxOnly, REASON)).isOk()).toBe(true);
    expect((await emailChange.change(ADMIN, laxOnly, ID_BODY)).isOk()).toBe(true);
  });

  it.each([
    ["has no staff role at all", plain],
    ["held a LAX Admin role that has ended", ended],
  ])("still lets client services act on an account that %s", async (_label, target) => {
    expect((await reset.reset(SUPPORT, target, REASON)).isOk()).toBe(true);
    expect((await emailChange.change(SUPPORT, target, ID_BODY)).isOk()).toBe(true);
  });

  it("does not leave a stray row behind", async () => {
    const rows = await db
      .select()
      .from(laxStaffRoleDirectory)
      .where(eq(laxStaffRoleDirectory.subjectId, plain));
    expect(rows).toEqual([]);
  });
});
