#!/usr/bin/env node
/**
 * Writes the gallery print sale fixture listing and client for LAX Admin's browser gate
 * (infrastructure/seed/gallery-sale-e2e-seed.ts). Hermetic local databases only (the CI stack):
 * the records are made up, so it refuses anything else. Safe to run again.
 *
 * Written as the database owner (`DATABASE_URL`), like the other fixture seeds the gate runs.
 */
import { closeDb, createDb, seedTargetEnvFromProcess } from "@auction/db";
import { seedGallerySaleE2eFixtures } from "../infrastructure/seed/gallery-sale-e2e-seed.js";

const env = seedTargetEnvFromProcess("DATABASE_URL");
if (!env.databaseUrl) throw new Error("DATABASE_URL (the database owner) is required");

const db = createDb(env.databaseUrl);
try {
  const result = await seedGallerySaleE2eFixtures(db, env);
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} finally {
  await closeDb(db);
}
