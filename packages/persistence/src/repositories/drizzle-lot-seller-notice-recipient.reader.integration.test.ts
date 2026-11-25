import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, legalEntityMember, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleLotSellerNoticeRecipientReader } from "./drizzle-lot-seller-notice-recipient.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleLotSellerNoticeRecipientReader (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleLotSellerNoticeRecipientReader(db);
  const entityId = randomUUID();
  const now = new Date();
  const ids = {
    owner: `seller-owner-${randomUUID()}`,
    admin: `seller-admin-${randomUUID()}`,
    consignor: `seller-consignor-${randomUUID()}`,
    finance: `seller-finance-${randomUUID()}`,
    viewer: `seller-viewer-${randomUUID()}`,
    pending: `seller-pending-${randomUUID()}`,
    removed: `seller-removed-${randomUUID()}`,
  };

  beforeAll(async () => {
    for (const id of Object.values(ids)) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: "Seller org",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: ids.owner,
      status: "approved",
    });
    await db.insert(legalEntityMember).values([
      { legalEntityId: entityId, userId: ids.owner, role: "owner", acceptedAt: now },
      { legalEntityId: entityId, userId: ids.admin, role: "admin", acceptedAt: now },
      { legalEntityId: entityId, userId: ids.consignor, role: "consignor", acceptedAt: now },
      { legalEntityId: entityId, userId: ids.finance, role: "finance", acceptedAt: now },
      { legalEntityId: entityId, userId: ids.viewer, role: "viewer", acceptedAt: now },
      { legalEntityId: entityId, userId: ids.pending, role: "owner", acceptedAt: null },
      {
        legalEntityId: entityId,
        userId: ids.removed,
        role: "owner",
        acceptedAt: now,
        removedAt: now,
      },
    ]);
  });

  afterAll(async () => {
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.delete(user).where(inArray(user.id, Object.values(ids)));
  });

  it("returns the account's active owners, admins and consignors, once each", async () => {
    const found = await reader.listSellerNoticeUserIds(entityId);
    expect([...found].sort()).toEqual([ids.owner, ids.admin, ids.consignor].sort());
  });

  it("reads inside the caller's transaction", async () => {
    const found = await db.transaction((tx) => reader.listSellerNoticeUserIds(entityId, tx));
    expect(found).toHaveLength(3);
  });

  it("returns nobody for an account with no members", async () => {
    expect(await reader.listSellerNoticeUserIds(randomUUID())).toEqual([]);
  });
});
