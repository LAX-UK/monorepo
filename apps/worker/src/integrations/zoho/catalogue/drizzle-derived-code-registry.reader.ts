import {
  type CodeRegistry,
  EMPTY_CODE_REGISTRY,
  type RegistryBackfillRow,
  planRegistryBackfill,
} from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import { artworkRegister } from "@auction/db/schema";
import type { ICodeRegistryStore } from "@auction/persistence/interfaces";
import { isNotNull } from "drizzle-orm";

/** Reads the code registry the catalogue conventions check against. */
export interface CodeRegistryReader {
  read(): Promise<CodeRegistry>;
}

/**
 * Until the registries are stored (the backfill, `zoho:code-registry-backfill`), the dry run uses
 * exactly what the backfill would store: every conforming artist code and every artist and
 * collection pair found in the register's stock codes (`planRegistryBackfill`). Read-only.
 */
export function deriveCodeRegistry(rows: readonly RegistryBackfillRow[]): CodeRegistry {
  return planRegistryBackfill(rows, EMPTY_CODE_REGISTRY).add;
}

/** Every stock code in the register with the artist it names, for the backfill and the dry run. */
export async function readRegisterCodes(db: Database): Promise<RegistryBackfillRow[]> {
  return db
    .select({
      stockCode: artworkRegister.stockCode,
      artistZohoId: artworkRegister.artistZohoId,
      artistName: artworkRegister.artistName,
    })
    .from(artworkRegister)
    .where(isNotNull(artworkRegister.stockCode));
}

export function createDrizzleDerivedCodeRegistryReader(db: Database): CodeRegistryReader {
  return {
    async read() {
      return deriveCodeRegistry(await readRegisterCodes(db));
    },
  };
}

/**
 * The registry the catalogue sync checks against: the stored one (0413) once the backfill has run,
 * else the one derived from the register as the dry run always has, so deploying changes nothing.
 */
export function createStoredOrDerivedCodeRegistryReader(
  stored: Pick<ICodeRegistryStore, "read" | "hasEntries">,
  derived: CodeRegistryReader,
): CodeRegistryReader {
  return {
    async read() {
      return (await stored.hasEntries()) ? stored.read() : derived.read();
    },
  };
}
