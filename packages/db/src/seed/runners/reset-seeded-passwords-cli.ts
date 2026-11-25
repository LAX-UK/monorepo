/**
 * Sets every already-seeded account on DATABASE_URL to the SEED_ACCOUNT_PASSWORD value and ends
 * its sign-ins, so accounts seeded before that secret existed stop accepting the local password
 * that is written in this public repository. It refuses production, any database without the demo
 * seed mark and a local (hermetic) database, and needs SEED_ACCOUNT_PASSWORD. It prints counts
 * only, never the value.
 *
 *   DATABASE_URL=... SEED_ACCOUNT_PASSWORD=... pnpm --filter @auction/db db:reset-seeded-passwords [--dry-run]
 */
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../../schema/index.js";
import { buildPgConnectionConfig } from "../../ssl.js";
import {
  type ResetSeededPasswordsCounts,
  resetSeededPasswords,
} from "../shared/reset-seeded-passwords.js";
import {
  type SeedTargetEnv,
  assertSeedEnvironment,
  seedTargetEnvFromProcess,
  withSeedTarget,
} from "../shared/seed-target-guard.js";
import { seededAccountEmails } from "../shared/seeded-account-emails.js";

const SEED = "reset-seeded-passwords";

type Tx = Parameters<typeof resetSeededPasswords>[0];

/**
 * Checks the target and the password, then resets the seeded accounts. Nothing is written on a
 * refusal. A hermetic database is refused too: the seeds already give it the local password.
 */
export function resetSeededAccountPasswords(
  tx: Tx,
  env: SeedTargetEnv,
  dryRun: boolean,
  reset: typeof resetSeededPasswords = resetSeededPasswords,
): Promise<ResetSeededPasswordsCounts> {
  return withSeedTarget(tx, SEED, env, async (password, target) => {
    if (target.hermetic) {
      throw new Error(`[${SEED}] refusing: a local database keeps the local password`);
    }
    return reset(tx, { emails: seededAccountEmails(), password, dryRun });
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const env = seedTargetEnvFromProcess();
  const url = assertSeedEnvironment(SEED, env);
  const pool = new pg.Pool({
    ...buildPgConnectionConfig(url),
    options: "-c lock_timeout=5s -c statement_timeout=60s",
  });
  try {
    const db = drizzle(pool, { schema });
    const counts = await db.transaction((tx) => resetSeededAccountPasswords(tx, env, dryRun));
    const prefix = dryRun
      ? "[reset-seeded-passwords] dry run, nothing written:"
      : "[reset-seeded-passwords]";
    console.log(`${prefix} accounts found ${counts.found}, not found ${counts.notFound}`);
    console.log(
      `${prefix} passwords ${dryRun ? "to update" : "updated"} ${counts.passwordsUpdated}, without a password ${counts.withoutPassword}`,
    );
    console.log(
      `${prefix} sessions ${dryRun ? "to end" : "ended"} ${counts.sessionsEnded}, tokens ${dryRun ? "to end" : "ended"} ${counts.tokensEnded}`,
    );
  } finally {
    await pool.end();
  }
}

if (
  process.argv[1]?.endsWith("reset-seeded-passwords-cli.ts") ||
  process.argv[1]?.endsWith("reset-seeded-passwords-cli.js")
) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
