import { RESTRICTED_MATERIAL_VALUES } from "@auction/artwork-register-contracts";
import { type Database, createDbFromPool } from "@auction/db";
import { shopAdminAudit } from "@auction/db/schema";
import { DrizzleArtworkRegisterRepository } from "@auction/persistence/repositories";
import { ADMIN_RESTRICTED_MATERIAL_VALUES } from "@auction/shop-contracts";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RestrictedMaterialClearanceService } from "../application/artwork-register/restricted-material-clearance.service.js";
import { integrationSuffix } from "../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../test-support/shop-integration-setup.js";
import { createRestrictedMaterialClearanceTransaction } from "./drizzle-restricted-material-clearance.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

const NOW = new Date("2026-11-24T09:00:00.000Z");
const registerOn = (session: Database) => new DrizzleArtworkRegisterRepository(session);

describe("restricted material values (PR 5 review nit 16)", () => {
  it("lets staff clear exactly the restricted values LAX knows, so the two lists never drift", () => {
    // An unknown Zoho value is an `unknown_code` hold fixed in Zoho, never cleared in LAX.
    expect([...ADMIN_RESTRICTED_MATERIAL_VALUES]).toEqual(
      RESTRICTED_MATERIAL_VALUES.filter((value) => value !== "None"),
    );
  });
});

/** Runs as `shop_app`: the clearance and its audit row in one transaction. */
describe.skipIf(!hasShopIntegrationDb)("restricted material clearance (Postgres)", () => {
  let shopPool: pg.Pool;
  let ownerPool: pg.Pool;
  const made: string[] = [];

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
  });

  afterAll(async () => {
    const owner = createDbFromPool(ownerPool);
    if (made.length > 0) {
      const list = sql.join(
        made.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      await owner.transaction(async (tx) => {
        await tx.execute(
          sql`ALTER TABLE artwork_register_event DISABLE TRIGGER artwork_register_event_append_only`,
        );
        await tx.execute(sql`DELETE FROM artwork_register_event WHERE register_id IN (${list})`);
        await tx.execute(
          sql`ALTER TABLE artwork_register_event ENABLE TRIGGER artwork_register_event_append_only`,
        );
        await tx.execute(
          sql`DELETE FROM domain_events WHERE aggregate_id IN (${sql.join(
            made.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
        await tx.execute(sql`DELETE FROM artwork_register WHERE id IN (${list})`);
      });
    }
    await shopPool.end();
    await ownerPool.end();
  });

  async function jewel(): Promise<string> {
    const created = await new DrizzleArtworkRegisterRepository(createDbFromPool(ownerPool)).issue(
      "object",
      {
        zohoProductId: `zoho-${integrationSuffix("j")}`,
        title: "Mourning brooch",
        artist: { zohoArtistId: null, name: "Maker unknown", code: "JWL" },
        medium: null,
        dimensions: null,
        year: null,
        imageRefs: [],
        catalogueStatus: "Available",
        bidItem: {
          itemType: "jewellery",
          maker: null,
          details: { materials: null, conditionSummary: null, provenance: null, fields: {} },
          proposedConsignor: null,
          restrictedMaterial: "Ivory",
          restrictedMaterialCleared: null,
        },
        collectionCode: "GEN",
      },
      "system",
      NOW,
    );
    if (!created.ok) throw new Error(created.message);
    made.push(created.entry.id);
    return created.entry.id;
  }

  const audits = async (registerId: string) =>
    createDbFromPool(ownerPool)
      .select({ id: shopAdminAudit.id })
      .from(shopAdminAudit)
      .where(eq(shopAdminAudit.targetId, registerId));

  const clearance = (
    transaction: ReturnType<typeof createRestrictedMaterialClearanceTransaction>,
  ) =>
    new RestrictedMaterialClearanceService({
      register: { clearRestrictedMaterial: async () => ({ ok: false, reason: "not_found" }) },
      transaction,
      now: () => NOW,
    });

  it("keeps no clearance when its audit row cannot be written", async () => {
    const registerId = await jewel();
    const db = createShopDb(shopPool);
    const failing = createRestrictedMaterialClearanceTransaction(db, registerOn, () => async () => {
      throw new Error("audit refused");
    });
    await expect(
      clearance(failing).clear({
        registerId,
        material: "Ivory",
        reason: "Antique, pre-1947",
        actorSubjectId: "admin-1",
      }),
    ).rejects.toThrow("audit refused");
    const entry = await new DrizzleArtworkRegisterRepository(createDbFromPool(ownerPool)).findById(
      registerId,
    );
    expect(entry?.bidItem?.restrictedMaterialCleared).toBeNull();
    expect(await audits(registerId)).toEqual([]);
  });

  it("writes the clearance and its audit row together", async () => {
    const registerId = await jewel();
    const db = createShopDb(shopPool);
    const outcome = await clearance(
      createRestrictedMaterialClearanceTransaction(
        db,
        registerOn,
        (session) => (row) => insertShopAdminAudit(session, row),
      ),
    ).clear({
      registerId,
      material: "Ivory",
      reason: "Antique, pre-1947",
      actorSubjectId: "admin-1",
    });
    expect(outcome.kind).toBe("cleared");
    const entry = await new DrizzleArtworkRegisterRepository(createDbFromPool(ownerPool)).findById(
      registerId,
    );
    expect(entry?.bidItem?.restrictedMaterialCleared).toBe("Ivory");
    expect(await audits(registerId)).toHaveLength(1);
  });
});
