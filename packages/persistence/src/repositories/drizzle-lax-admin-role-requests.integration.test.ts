import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  domainEvent,
  shopStaffAccessInbox,
  shopStaffMember,
  shopStaffRoleAssignment,
  user,
} from "@auction/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LaxLastAdministratorRefused } from "../interfaces/lax-admin-roles.repository.js";
import { DrizzleLaxAdminRolesRepository } from "./drizzle-lax-admin-roles.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("LAX Admin role removal requests (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const actorId = `lax_req_actor_${run}`;
  const firstId = `lax_req_first_${run}`;
  const secondId = `lax_req_second_${run}`;
  const thirdId = `lax_req_third_${run}`;
  const subjects = [actorId, firstId, secondId, thirdId];
  /** Administrators already in the database before this suite adds its own two. */
  let baseline = 0;

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const laxRoles = new DrizzleLaxAdminRolesRepository(db);

  async function clearRequests(): Promise<void> {
    const events = await db
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(eq(domainEvent.aggregateType, "user"), inArray(domainEvent.aggregateId, subjects)),
      );
    const ids = events.map((e) => e.id);
    if (ids.length > 0) {
      await db.delete(shopStaffAccessInbox).where(inArray(shopStaffAccessInbox.eventId, ids));
    }
    await db
      .delete(domainEvent)
      .where(
        and(eq(domainEvent.aggregateType, "user"), inArray(domainEvent.aggregateId, subjects)),
      );
  }

  async function cleanup(): Promise<void> {
    await clearRequests();
    await db
      .delete(domainEvent)
      .where(
        and(eq(domainEvent.aggregateType, "user"), inArray(domainEvent.aggregateId, subjects)),
      );
    await db
      .delete(shopStaffRoleAssignment)
      .where(inArray(shopStaffRoleAssignment.identitySubjectId, subjects));
    await db.delete(shopStaffMember).where(inArray(shopStaffMember.identitySubjectId, subjects));
    await db.delete(user).where(inArray(user.id, subjects));
  }

  beforeAll(async () => {
    await cleanup();
    baseline = await laxRoles.countOtherActiveAdministrators(actorId, new Date());
    const t = new Date();
    await db.insert(user).values(
      subjects.map((id) => ({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: t,
        updatedAt: t,
      })),
    );
    for (const id of [firstId, secondId]) {
      await db.insert(shopStaffMember).values({ identitySubjectId: id, role: "shop_admin" });
      await db.insert(shopStaffRoleAssignment).values({
        identitySubjectId: id,
        role: "shop_admin",
        startsAt: new Date(Date.now() - 60_000),
      });
    }
  });

  beforeEach(async () => {
    await clearRequests();
    // Counts are read against what the database held before the suite made its two.
    expect(await laxRoles.countOtherActiveAdministrators(actorId, new Date())).toBe(baseline + 2);
  });

  afterAll(cleanup);

  const removal = (subjectId: string) =>
    laxRoles.requestRemoval({
      subjectId,
      role: "shop_admin",
      reason: "Moving teams",
      actorSubjectId: actorId,
    });

  const revokedEventOf = async (subjectId: string) => {
    const [event] = await db
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateId, subjectId),
          eq(domainEvent.eventType, "lax.staff_access.revoked"),
        ),
      );
    return event?.id ?? 0;
  };

  const settle = async (eventId: number, status: "completed" | "dead") => {
    await db.insert(shopStaffAccessInbox).values({
      eventId,
      eventType: "lax.staff_access.revoked",
      status,
      payload: {},
    });
  };

  it("lets only one of two administrators go when both are asked at the same moment", async () => {
    const outcomes = await Promise.allSettled([removal(firstId), removal(secondId)]);

    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.filter((o) => o.status === "rejected");
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      LaxLastAdministratorRefused,
    );
  });

  it("refuses the second removal asked after the first while LAX Admin has not settled it", async () => {
    await removal(firstId);

    await expect(removal(secondId)).rejects.toBeInstanceOf(LaxLastAdministratorRefused);
    expect(await laxRoles.countOtherActiveAdministrators(secondId, new Date())).toBe(baseline);
  });

  it("counts a removal LAX Admin refused as never asked, and one it is still retrying as asked", async () => {
    await removal(firstId);
    const eventId = await revokedEventOf(firstId);
    await db.insert(shopStaffAccessInbox).values({
      eventId,
      eventType: "lax.staff_access.revoked",
      status: "failed",
      payload: {},
    });
    expect(await laxRoles.countOtherActiveAdministrators(secondId, new Date())).toBe(baseline);

    await db
      .update(shopStaffAccessInbox)
      .set({ status: "dead" })
      .where(eq(shopStaffAccessInbox.eventId, eventId));
    expect(await laxRoles.countOtherActiveAdministrators(secondId, new Date())).toBe(baseline + 1);
    await expect(removal(secondId)).resolves.toBeUndefined();
  });

  it("does not wait on a removal once LAX Admin has applied it", async () => {
    await removal(firstId);
    await settle(await revokedEventOf(firstId), "completed");
    // Applied: the directory would no longer list the first; here only the event is settled.
    expect(await laxRoles.countOtherActiveAdministrators(secondId, new Date())).toBe(baseline + 1);
  });

  it("reads the open requests under the Bid API's own database grants", async () => {
    await removal(firstId);
    class RolledBack extends Error {}
    await db
      .transaction(async (tx) => {
        await tx.execute(sql`set local role api_app`);
        const asApi = new DrizzleLaxAdminRolesRepository(tx as unknown as Database);
        expect(await asApi.countOtherActiveAdministrators(secondId, new Date())).toBe(baseline);
        expect(await asApi.listOpenRequests(firstId)).toHaveLength(1);
        // Only the event and its status are readable; the rest of the inbox row stays denied.
        await expect(
          tx.execute(sql`select payload from shop_staff_access_inbox limit 1`),
        ).rejects.toThrow();
        throw new RolledBack();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RolledBack)) throw error;
      });
  });

  describe("an administrator whose grant ends soon", () => {
    const grantEndingIn = async (days: number) => {
      await db.insert(shopStaffMember).values({ identitySubjectId: thirdId, role: "shop_admin" });
      await db.insert(shopStaffRoleAssignment).values({
        identitySubjectId: thirdId,
        role: "shop_admin",
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + days * 24 * 3_600_000),
      });
    };
    const dropThird = async () => {
      await db
        .delete(shopStaffRoleAssignment)
        .where(eq(shopStaffRoleAssignment.identitySubjectId, thirdId));
      await db.delete(shopStaffMember).where(eq(shopStaffMember.identitySubjectId, thirdId));
    };

    it("does not keep LAX Admin covered inside the cover horizon", async () => {
      await grantEndingIn(3);
      try {
        expect(await laxRoles.countOtherActiveAdministrators(firstId, new Date())).toBe(
          baseline + 1,
        );
      } finally {
        await dropThird();
      }
    });

    it("does once the end date is beyond it", async () => {
      await grantEndingIn(30);
      try {
        expect(await laxRoles.countOtherActiveAdministrators(firstId, new Date())).toBe(
          baseline + 2,
        );
      } finally {
        await dropThird();
      }
    });
  });
});
