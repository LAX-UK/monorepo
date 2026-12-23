#!/usr/bin/env node
/**
 * Writes the LAX-side records the Zoho sandbox's test artworks need on the TEST environment: the
 * test artists for Zoho artist codes AR, BI and CM, the stock locations and a test consignor
 * (infrastructure/seed/zoho-sandbox-test-seed.ts). Databases marked "test" or "local" only; it
 * refuses production and any unmarked database. Never calls Zoho. Safe to run again, and worth
 * running again after the Zoho sync brings in more sandbox artworks.
 *
 * Written as the database owner (`DATABASE_URL`), like the other fixture seeds.
 */
import { closeDb, createDb, seedTargetEnvFromProcess } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleConsignorAgreementStore,
  DrizzleStockLocationStore,
} from "@auction/persistence/repositories";
import { seedZohoSandboxTestFixtures } from "../infrastructure/seed/zoho-sandbox-test-seed.js";

const env = seedTargetEnvFromProcess("DATABASE_URL");
if (!env.databaseUrl) throw new Error("DATABASE_URL (the database owner) is required");

const db = createDb(env.databaseUrl);
try {
  const result = await seedZohoSandboxTestFixtures(db, env, (session) => ({
    register: new DrizzleArtworkRegisterRepository(session),
    locations: new DrizzleStockLocationStore(session),
    consignors: new DrizzleConsignorAgreementStore(session),
  }));
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} finally {
  await closeDb(db);
}
