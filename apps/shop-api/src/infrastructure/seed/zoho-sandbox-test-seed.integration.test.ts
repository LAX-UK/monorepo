import type { NewArtworkRegisterEntry } from "@auction/artwork-register-contracts";
import { createDbFromPool } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleConsignorAgreementStore,
  DrizzleStockLocationStore,
} from "@auction/persistence/repositories";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hasShopIntegrationDb,
  ownerUrl,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createDrizzleLaxArtArtistDirectory } from "../drizzle-lax-art-offer.js";
import {
  ZOHO_SANDBOX_TEST_CONSIGNOR,
  ZOHO_SANDBOX_TEST_LOCATIONS,
  type ZohoSandboxTestStoresOn,
  seedZohoSandboxTestFixtures,
} from "./zoho-sandbox-test-seed.js";

const storesOn: ZohoSandboxTestStoresOn = (session) => ({
  register: new DrizzleArtworkRegisterRepository(session),
  locations: new DrizzleStockLocationStore(session),
  consignors: new DrizzleConsignorAgreementStore(session),
});

function sandboxEntry(stockCode: string, zohoProductId: string): NewArtworkRegisterEntry {
  return {
    zohoProductId,
    stockCode,
    kind: "original",
    sourceOriginalId: null,
    title: `Sandbox fixture ${stockCode}`,
    artist: { zohoArtistId: null, name: "Ada Rowe (test)", code: "AR" },
    medium: "Oil on canvas",
    dimensions: "40 x 50 cm",
    year: 2026,
    imageRefs: [],
    catalogueStatus: "Available",
  };
}

describe.skipIf(!hasShopIntegrationDb)("seed:zoho-sandbox-test (Postgres)", () => {
  let ownerPool: pg.Pool;
  let shopPool: pg.Pool;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    await ownerPool.query(
      `insert into demo_seed_target (environment, database_name, marked_by)
       values ('local', current_database(), 'shop integration test') on conflict do nothing`,
    );
  });

  afterAll(async () => {
    await shopPool.end();
    await ownerPool.end();
  });

  it("writes the test artists, locations and consignor once, and keeps a consignor staff set", async () => {
    const db = createDbFromPool(ownerPool);
    const env = { databaseUrl: ownerUrl };
    const register = new DrizzleArtworkRegisterRepository(db);
    const consignors = new DrizzleConsignorAgreementStore(db);

    // Two sandbox artworks the Zoho sync already brought in: one with no consignor, one that
    // staff already said LAX owns.
    const ids: string[] = [];
    for (const [code, product] of [
      ["LAX-ORI-AR-PC-26-0001", "sandbox-seed-test-1"],
      ["LAX-ORI-AR-PC-26-0002", "sandbox-seed-test-2"],
    ] as const) {
      const existing = await register.findByStockCode(code);
      if (existing) {
        ids.push(existing.id);
        continue;
      }
      const made = await register.create(sandboxEntry(code, product), "zoho", new Date());
      if (!made.ok) throw new Error(made.reason);
      ids.push(made.entry.id);
    }
    const [unset, staffSet] = ids as [string, string];
    if (!(await consignors.currentConsignors([staffSet])).get(staffSet)) {
      const set = await consignors.setConsignor({
        registerId: staffSet,
        consignor: { kind: "lax" },
        reason: null,
        actor: "staff:someone",
        now: new Date(),
      });
      expect(set.ok).toBe(true);
    }

    const first = await seedZohoSandboxTestFixtures(db, env, storesOn);
    const again = await seedZohoSandboxTestFixtures(db, env, storesOn);
    // The shared database keeps them between runs, so the first run may have found them already.
    expect(again.created).toEqual([]);
    expect(again.artists).toEqual(first.artists);
    expect(again.locations).toEqual(first.locations);

    // "Offer on lax.art" finds an artist for each sandbox code.
    const directory = createDrizzleLaxArtArtistDirectory(db);
    for (const [code, name] of [
      ["AR", "Ada Rowe (test)"],
      ["BI", "Ben Ilsley (test)"],
      ["CM", "Cleo Marsh (test)"],
    ] as const) {
      expect(await directory.findByZohoArtistCode(code)).toEqual({
        artistId: first.artists[code],
        displayName: name,
        archived: false,
      });
    }

    // "Move..." has active places to move to.
    const places = await new DrizzleStockLocationStore(db).listLocations({ includeRetired: false });
    expect(places.map((place) => place.name)).toEqual(
      expect.arrayContaining(ZOHO_SANDBOX_TEST_LOCATIONS.map((place) => place.name)),
    );

    // The unset artwork has the test consignor; the one staff set keeps theirs.
    const now = await consignors.currentConsignors([unset, staffSet]);
    expect(now.get(unset)?.consignor).toEqual({
      kind: "client",
      partyId: ZOHO_SANDBOX_TEST_CONSIGNOR.partyId,
    });
    expect(now.get(staffSet)?.consignor).toEqual({ kind: "lax" });
    expect(again.consigned).toContain("LAX-ORI-AR-PC-26-0001");
    expect(again.consigned).not.toContain("LAX-ORI-AR-PC-26-0002");
    expect(again.awaitingSync).toContain("LAX-ORI-CM-PC-26-0003");

    // Staff can find the consignor in "Set consignor" (clients are person or gallery parties).
    const { rows } = await ownerPool.query<{ kind: string; display_name: string }>(
      "select kind, display_name from shop_party where id = $1",
      [ZOHO_SANDBOX_TEST_CONSIGNOR.partyId],
    );
    expect(rows[0]).toEqual({ kind: "gallery", display_name: ZOHO_SANDBOX_TEST_CONSIGNOR.name });
  });

  it("refuses a production address before anything is written", async () => {
    const db = createDbFromPool(ownerPool);
    await expect(
      seedZohoSandboxTestFixtures(
        db,
        { databaseUrl: "postgresql://u:p@lax-prod-db.example.com/x" },
        storesOn,
      ),
    ).rejects.toThrow(/production/);
  });
});
