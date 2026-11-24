import {
  type ArtistCodeEntry,
  type CodeRegistry,
  type CollectionCodeEntry,
  parseStockCode,
} from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import { artworkRegister } from "@auction/db/schema";
import type { ICodeRegistryStore } from "@auction/persistence/interfaces";
import { and, isNotNull } from "drizzle-orm";

/** Reads the code registry the catalogue conventions check against. */
export interface CodeRegistryReader {
  read(): Promise<CodeRegistry>;
}

/**
 * Until the registries are stored (PR 3 backfills them from the codes already issued), the dry
 * run uses exactly that backfill: every artist code and every artist and collection pair found in
 * the register's stock codes. Read-only. An artist with two codes in the register keeps the first
 * (by code), as the backfill will report the other.
 */
export function deriveCodeRegistry(
  rows: readonly {
    stockCode: string;
    artistCode: string;
    artistZohoId: string | null;
    artistName: string;
  }[],
): CodeRegistry {
  const artists = new Map<string, ArtistCodeEntry>();
  const coded = new Set<string>();
  const collections = new Map<string, CollectionCodeEntry>();
  for (const row of [...rows].sort((a, b) => a.stockCode.localeCompare(b.stockCode))) {
    const parts = parseStockCode(row.stockCode);
    if (!parts) continue;
    if (row.artistZohoId && !artists.has(parts.artist) && !coded.has(row.artistZohoId)) {
      artists.set(parts.artist, {
        code: parts.artist,
        zohoArtistId: row.artistZohoId,
        name: row.artistName,
      });
      coded.add(row.artistZohoId);
    }
    const key = `${parts.artist}-${parts.second}`;
    if (!collections.has(key)) {
      collections.set(key, { artistCode: parts.artist, code: parts.second, name: parts.second });
    }
  }
  return { artists: [...artists.values()], collections: [...collections.values()], makers: [] };
}

export function createDrizzleDerivedCodeRegistryReader(db: Database): CodeRegistryReader {
  return {
    async read() {
      const rows = await db
        .select({
          stockCode: artworkRegister.stockCode,
          artistCode: artworkRegister.artistCode,
          artistZohoId: artworkRegister.artistZohoId,
          artistName: artworkRegister.artistName,
        })
        .from(artworkRegister)
        .where(and(isNotNull(artworkRegister.stockCode)));
      return deriveCodeRegistry(rows);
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
