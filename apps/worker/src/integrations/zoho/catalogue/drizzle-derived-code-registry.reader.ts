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

/** The registry derived from the register, and the register's codes it is derived from. */
export type DerivedCodeRegistryReader = CodeRegistryReader & {
  rows(): Promise<RegistryBackfillRow[]>;
};

export function createDrizzleDerivedCodeRegistryReader(db: Database): DerivedCodeRegistryReader {
  return {
    rows: () => readRegisterCodes(db),
    async read() {
      return deriveCodeRegistry(await readRegisterCodes(db));
    },
  };
}

/**
 * The stored registry with what the backfill would add to it from the register now, read together.
 * A code that reaches the register after the backfill (an off-list original taken in from a typed
 * code during the canary) is so known at once, without waiting for the backfill to run again; the
 * backfill's own rules decide, so nothing that clashes with a stored entry is added.
 */
export function storedWithDerived(
  stored: CodeRegistry,
  rows: readonly RegistryBackfillRow[],
): CodeRegistry {
  const { add } = planRegistryBackfill(rows, stored);
  return {
    artists: [...stored.artists, ...add.artists],
    collections: [...stored.collections, ...add.collections],
    makers: [...stored.makers, ...add.makers],
  };
}

/**
 * The registry the catalogue sync checks against: the stored one (0413) together with what the
 * register adds to it (see `storedWithDerived`), or, before the backfill has stored anything, the
 * one derived from the register as the dry run always has, so deploying changes nothing.
 */
export function createStoredOrDerivedCodeRegistryReader(
  stored: Pick<ICodeRegistryStore, "read" | "hasEntries">,
  derived: Pick<DerivedCodeRegistryReader, "rows">,
): CodeRegistryReader {
  return {
    async read() {
      const rows = await derived.rows();
      if (!(await stored.hasEntries())) return deriveCodeRegistry(rows);
      return storedWithDerived(await stored.read(), rows);
    },
  };
}
