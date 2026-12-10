import type { CodeRegistry, RegistryBackfillRow } from "@auction/artwork-register-contracts";
import type { ShopTransactionEffects } from "./shop-unit-of-work.js";

type Dated<T> = T & { addedAt: Date };

/** The registries as lax admin lists them, with when each entry was added. */
export type DatedCodeRegistry = {
  artists: Dated<CodeRegistry["artists"][number]>[];
  collections: Dated<CodeRegistry["collections"][number]>[];
  makers: Dated<CodeRegistry["makers"][number]>[];
};

/** What lax admin reads about the registries, outside any write. */
export type CodeRegistryReads = {
  registry(): Promise<DatedCodeRegistry>;
  /** Every artist the register knows from Zoho, with its name (`registerArtistName`'s rule). */
  registerArtists(): Promise<RegisterArtist[]>;
  /** Every stock code in the register with the artist it names: codes already issued. */
  registerCodes(): Promise<RegistryBackfillRow[]>;
};

export type RegisterArtist = { zohoArtistId: string; name: string };

/** The registry store bound to one unit of work, so an entry commits with its audit row. */
export type CodeRegistryWrites = {
  read(): Promise<CodeRegistry>;
  /**
   * The artist's name as the register has it from Zoho (its most common spelling, then the first
   * alphabetically: the same rule as `registerArtists`), or null when no work names that artist.
   */
  registerArtistName(zohoArtistId: string): Promise<string | null>;
  /** The register's stock codes, read in this unit of work (see `CodeRegistryReads`). */
  registerCodes(): Promise<RegistryBackfillRow[]>;
  /** Adds entries not there yet (never changes one); how many of each were added. */
  add(
    entries: CodeRegistry,
    actor: `staff:${string}`,
    at: Date,
  ): Promise<{ artists: number; collections: number; makers: number }>;
};

export type CodeRegistryWritesFor = (tx: ShopTransactionEffects) => CodeRegistryWrites;
