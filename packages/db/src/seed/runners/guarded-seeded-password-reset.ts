import {
  type SeedTargetEnv,
  assertSeedTarget,
  seedAccountPassword,
} from "../shared/seed-target-guard.js";
import { seededAccountEmails } from "../shared/seeded-account-emails.js";

const SEED = "reset-seeded-passwords";

type Queryable = Parameters<typeof assertSeedTarget>[0];

/** What the identity service's reset command is given: the seeded emails and the new value. */
export type SeededPasswordResetInput = {
  emails: readonly string[];
  /** Never logged or returned. */
  password: string;
  dryRun: boolean;
};

/**
 * Checks the target and picks the password, then hands the seeded emails to `reset` (the issuer's
 * identity maintenance command, which owns every identity table write). Nothing runs when the
 * target or the password is refused. A hermetic database is refused too: the seeds already give
 * it the local password.
 */
export async function guardedSeededPasswordReset<Counts>(
  db: Queryable,
  env: SeedTargetEnv,
  options: { dryRun: boolean },
  reset: (input: SeededPasswordResetInput) => Promise<Counts>,
): Promise<Counts> {
  const target = await assertSeedTarget(db, SEED, env);
  const password = seedAccountPassword(target, env, SEED);
  if (target.hermetic) {
    throw new Error(`[${SEED}] refusing: a local database keeps the local password`);
  }
  return reset({ emails: seededAccountEmails(), password, dryRun: options.dryRun });
}
