import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { domainEvent, shopStaffMember, shopStaffRoleAssignment, user } from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LaxLastAdministratorRefused } from "../interfaces/lax-admin-roles.repository.js";
import { DrizzleLaxAdminRolesRepository } from "./drizzle-lax-admin-roles.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("LAX Admin role removal requests (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const actorId = `lax_req_actor_${run}`;
  const firstId = `lax_req_first_${run}`;
  const secondId = `lax_req_second_${run}`;
  const subjects = [actorId, firstId, secondId];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const laxRoles = new DrizzleLaxAdminRolesRepository(db);

  async function cleanup(): Promise<void> {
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

  afterAll(cleanup);

  it("lets only as many administrators go as leave one behind, even asked at the same moment", async () => {
    const now = new Date();
    const others = (await laxRoles.countOtherActiveAdministrators(firstId, now)) - 1; // not counting the second
    const removal = (subjectId: string) =>
      laxRoles.requestRemoval({
        subjectId,
        role: "shop_admin",
        reason: "Moving teams",
        actorSubjectId: actorId,
      });

    const outcomes = await Promise.allSettled([removal(firstId), removal(secondId)]);

    const refused = outcomes.filter(
      (o) => o.status === "rejected" && o.reason instanceof LaxLastAdministratorRefused,
    );
    const done = outcomes.filter((o) => o.status === "fulfilled");
    expect(done.length).toBe(Math.min(2, others + 1));
    expect(refused.length).toBe(2 - done.length);
  });
});
