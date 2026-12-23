import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { atgAuctionLink, legalEntity, sale } from "@auction/db/schema";
import { DrizzleLotRepository, DrizzleSaleRepository } from "@auction/persistence/repositories";
import { eq, isNotNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { SaleListReadService } from "./sale-list-read.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * `GET /sales?pinned=1` for an anonymous viewer, on the real sale repository: only a public
 * pinned sale is read, in pin order, whatever statuses the caller asks for.
 */
describe.skipIf(!HAS_DB)("pinned sales on the public sale list (integration)", () => {
  it("offers an anonymous viewer only the public pinned sale, in pin order", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const tag = randomUUID().slice(0, 8);
    const sellerUser = `pinned-public-${tag}`;
    const entityId = randomUUID();
    const ids = {
      first: randomUUID(),
      second: randomUUID(),
      draft: randomUUID(),
      cancelled: randomUUID(),
      test: randomUUID(),
      atgPrivateTest: randomUUID(),
      deleted: randomUUID(),
    };
    const hidden = ["draft", "cancelled", "test", "atgPrivateTest", "deleted"] as const;
    const rollback = new Error("rollback_public_pinned");
    const start = new Date("2091-03-01T10:00:00Z");
    const end = new Date("2091-03-02T10:00:00Z");

    await seedIdentityUserFixtures(db, [
      { id: sellerUser, name: "Seller", email: `${sellerUser}@integration.test` },
    ]);
    try {
      await db.transaction(async (tx) => {
        const now = new Date();
        // Other test files may hold pins in the shared database; this transaction is rolled back.
        await tx.update(sale).set({ homePinOrder: null }).where(isNotNull(sale.homePinOrder));
        await tx.insert(legalEntity).values({
          id: entityId,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: sellerUser,
          status: "approved",
          createdAt: now,
          updatedAt: now,
        });
        const row = (
          key: keyof typeof ids,
          status: "draft" | "scheduled" | "cancelled",
          extra: Partial<typeof sale.$inferInsert> = {},
        ) => ({
          id: ids[key],
          title: `Pinned ${key} ${tag}`,
          status,
          homePinOrder: null,
          deliveryMode: "online" as const,
          startTime: start,
          endTime: end,
          createdByLegalEntityId: entityId,
          ...extra,
        });
        await tx
          .insert(sale)
          .values([
            row("first", "scheduled"),
            row("second", "scheduled"),
            row("draft", "draft"),
            row("cancelled", "cancelled"),
            row("test", "scheduled", { isTest: true }),
            row("atgPrivateTest", "draft"),
            row("deleted", "scheduled", { deletedAt: now }),
          ]);
        await tx.insert(atgAuctionLink).values({
          saleId: ids.atgPrivateTest,
          atgAuctionId: `atg-${tag}`,
          remoteStatus: "published",
          distribution: "private_test",
        });
        // The pin order is unique among live sales (three pins), so each hidden sale is pinned
        // in turn, ahead of the two public ones.
        const pin = async (key: keyof typeof ids, order: number) => {
          await tx.update(sale).set({ homePinOrder: order }).where(eq(sale.id, ids[key]));
        };

        const saleRepo = new DrizzleSaleRepository(tx as never);
        const svc = new SaleListReadService(
          saleRepo,
          new DrizzleLotRepository(tx as never),
          { resolveManyUnique: async () => new Map() } as never,
          {
            lookupByKeys: async () => new Map(),
            buildGalleryImages: async () => [],
            buildGalleryImagesWithLookup: async () => [],
          } as never,
        );
        const read = async (statuses?: ("draft" | "cancelled" | "scheduled")[]) =>
          (
            await svc.listForPublicApi({
              pinnedOnly: true,
              ...(statuses ? { statuses } : {}),
              limit: 3,
              offset: 0,
            })
          ).data.map((r) => r.sale.id);

        for (const key of hidden) {
          await tx.update(sale).set({ homePinOrder: null }).where(isNotNull(sale.homePinOrder));
          await pin(key, 1);
          // The later pin leads in the list only if pin order, not start or id, decides.
          await pin("second", 2);
          await pin("first", 3);
          for (const statuses of [
            undefined,
            ["draft", "cancelled"] as const,
            ["scheduled"] as const,
          ]) {
            const asked = statuses ? [...statuses] : undefined;
            const shown = await read(asked);
            // Asking only for hidden statuses reads nothing; otherwise the public pins, in order.
            const expected =
              statuses?.includes("scheduled" as never) === false ? [] : [ids.second, ids.first];
            expect(shown, `${key} ${statuses?.join(",") ?? "default"}`).toEqual(expected);
          }
        }
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    } finally {
      await deleteIdentityUserFixtures(db, [sellerUser]);
    }
  });
});
