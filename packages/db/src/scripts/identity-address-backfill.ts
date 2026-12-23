import { countryToIso } from "@auction/identity-contracts";

/** A Bid address the identity address book does not hold yet. */
export interface MissingAddress {
  id: string;
  userId: string;
  email: string;
  country: string;
}

/** Port: copies one address into the address book. Only called when applying. */
export type CopyAddress<T extends MissingAddress = MissingAddress> = (
  address: T,
  country: string,
) => Promise<void>;

export interface BackfillCounts {
  /** Addresses copied (apply) or that would be copied (dry run). */
  copy: number;
  /** Addresses whose country cannot be read; left in Bid's table. */
  unreadableCountry: number;
  /** Addresses of purged accounts; skipped. */
  purgedAccount: number;
}

export interface BackfillOptions {
  dryRun: boolean;
}

/** Strict argv parsing: `--dry-run` is the only flag; anything else throws. */
export function parseBackfillArgs(argv: readonly string[]): BackfillOptions {
  let dryRun = false;
  for (const arg of argv) {
    if (arg === "--") continue;
    if (arg !== "--dry-run") throw new Error(`Unknown argument "${arg}" (expected --dry-run)`);
    if (dryRun) throw new Error("--dry-run was given more than once");
    dryRun = true;
  }
  return { dryRun };
}

export function formatBackfillSummary(counts: BackfillCounts, options: BackfillOptions): string {
  const mode = options.dryRun ? "dry run (nothing written)" : "applied";
  const verb = options.dryRun ? "would_copy" : "copied";
  return `backfill ${mode}: ${verb}=${counts.copy} unreadable_country=${counts.unreadableCountry} purged_account=${counts.purgedAccount}`;
}

/**
 * Sorts each missing address into a category and, unless this is a dry run, copies the readable
 * ones. Reports counts only: ids, emails and country text are never returned or logged.
 */
export async function backfillIdentityAddresses<T extends MissingAddress>(
  missing: readonly T[],
  options: BackfillOptions,
  copyAddress: CopyAddress<T>,
): Promise<BackfillCounts> {
  const counts: BackfillCounts = { copy: 0, unreadableCountry: 0, purgedAccount: 0 };
  for (const address of missing) {
    if (address.email === `deleted+${address.userId}@purged.invalid`) {
      counts.purgedAccount++;
      continue;
    }
    const country = countryToIso(address.country);
    if (!country) {
      counts.unreadableCountry++;
      continue;
    }
    if (!options.dryRun) await copyAddress(address, country);
    counts.copy++;
  }
  return counts;
}
