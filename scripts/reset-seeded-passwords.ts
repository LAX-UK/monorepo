import process from "node:process";
import { createAccountPasswordResetCommand } from "../apps/auth/src/infrastructure/create-account-password-reset-command.ts";
import { guardedSeededPasswordReset } from "../packages/db/src/seed/runners/guarded-seeded-password-reset.ts";
import { seedTargetEnvFromProcess } from "../packages/db/src/seed/shared/seed-target-guard.ts";
import { closeIdentityDb, createIdentityDb } from "../packages/identity-db/src/client.ts";

/**
 * Sets every already-seeded account on DATABASE_URL to the SEED_ACCOUNT_PASSWORD value and ends
 * its sign-ins in every app, so accounts seeded before that secret existed stop accepting the
 * local password that is written in this public repository. The seed guard refuses production,
 * a database without the demo seed mark and a local database. It prints counts only, never the
 * value.
 *
 *   DATABASE_URL=... SEED_ACCOUNT_PASSWORD=... pnpm db:reset-seeded-passwords [--dry-run]
 */

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const env = seedTargetEnvFromProcess();
  if (!env.databaseUrl) throw new Error("[reset-seeded-passwords] a database address is required");
  const db = createIdentityDb(env.databaseUrl);
  try {
    const command = createAccountPasswordResetCommand(db);
    const counts = await guardedSeededPasswordReset(db, env, { dryRun }, (input) =>
      command.run(input),
    );
    const prefix = dryRun
      ? "[reset-seeded-passwords] dry run, nothing written:"
      : "[reset-seeded-passwords]";
    const verb = (done: string, planned: string) => (dryRun ? planned : done);
    console.log(`${prefix} accounts found ${counts.found}, not found ${counts.notFound}`);
    console.log(
      `${prefix} passwords ${verb("updated", "to update")} ${counts.passwordsUpdated}, without a password ${counts.withoutPassword}`,
    );
    console.log(
      `${prefix} sessions ${verb("ended", "to end")} ${counts.sessionsEnded}, refresh tokens ${verb("ended", "to end")} ${counts.tokensEnded}`,
    );
    const extra = counts.extraAccess;
    console.log(
      `${prefix} sign-in methods that stay after a password change (review them): passkeys ${extra.passkeys}, two-step setups ${extra.twoStepSetups}, linked Google or Apple accounts ${extra.linkedSocialAccounts}, staff access markers ${extra.staffAccessMarkers}`,
    );
  } finally {
    await closeIdentityDb(db);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
