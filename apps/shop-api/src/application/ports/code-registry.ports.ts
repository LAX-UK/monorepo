import type { CodeRegistry } from "@auction/artwork-register-contracts";
import type { ShopTransactionEffects } from "./shop-unit-of-work.js";

type Dated<T> = T & { addedAt: Date };

/** The registries as LAX Admin lists them, with when each entry was added. */
export type DatedCodeRegistry = {
  artists: Dated<CodeRegistry["artists"][number]>[];
  collections: Dated<CodeRegistry["collections"][number]>[];
  makers: Dated<CodeRegistry["makers"][number]>[];
};

/** What LAX Admin reads about the registries, outside any write. */
export type CodeRegistryReads = {
  registry(): Promise<DatedCodeRegistry>;
  /** Artists the register knows from Zoho (id and name) that have no code yet, by name. */
  uncodedArtists(): Promise<{ zohoArtistId: string; name: string }[]>;
};

/** The registry store bound to one unit of work, so an entry commits with its audit row. */
export type CodeRegistryWrites = {
  read(): Promise<CodeRegistry>;
  /** The artist's name as the register has it from Zoho, or null when no work names that artist. */
  registerArtistName(zohoArtistId: string): Promise<string | null>;
  /** Adds entries not there yet (never changes one); how many of each were added. */
  add(
    entries: CodeRegistry,
    actor: `staff:${string}`,
    at: Date,
  ): Promise<{ artists: number; collections: number; makers: number }>;
};

export type CodeRegistryWritesFor = (tx: ShopTransactionEffects) => CodeRegistryWrites;
