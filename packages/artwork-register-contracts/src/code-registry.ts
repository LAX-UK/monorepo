import { GENERIC_MAKER_CODE, MAKER_CODE_PATTERN } from "./object-stock-code.js";
import { ARTIST_CODE_PATTERN, COLLECTION_CODE_PATTERN } from "./stock-code.js";

/**
 * The code registries LAX owns: artist codes, collection codes per artist, and maker codes for Bid
 * items. Each code is a part of identity codes only LAX issues, so the registries are append-only:
 *
 * - **Unique.** An artist code names one Zoho `Artists` record and an artist has one code; a
 *   collection code is unique within its artist; a maker code is unique.
 * - **Never renamed.** Once added, an entry's code, name and owner do not change, because numbers
 *   have been, or may be, issued under it.
 * - **Never reused.** An entry is never removed, so its code can never be given to something else.
 *
 * Zoho shows the codes as picklists (`Collection_Code`, `Maker_Code`) or read-only
 * (`Artists.Artist_Code1`); a value Zoho sends that is not in the registry is a hold.
 */

export type ArtistCodeEntry = {
  /** 2 to 3 capital letters, for example `MP`. */
  code: string;
  zohoArtistId: string;
  name: string;
};

export type CollectionCodeEntry = {
  artistCode: string;
  /** 2 to 4 capitals or digits, for example `GAC`. Unique within the artist. */
  code: string;
  name: string;
};

export type MakerCodeEntry = {
  /** 2 to 4 capitals or digits. `GEN` is reserved for "no maker". */
  code: string;
  name: string;
};

export type CodeRegistry = {
  artists: readonly ArtistCodeEntry[];
  collections: readonly CollectionCodeEntry[];
  makers: readonly MakerCodeEntry[];
};

export const EMPTY_CODE_REGISTRY: CodeRegistry = { artists: [], collections: [], makers: [] };

export const REGISTRY_REFUSALS = [
  "invalid_code",
  "code_taken",
  "artist_already_coded",
  "unknown_artist",
  "reserved_code",
  "entry_changed",
  "entry_removed",
] as const;
export type RegistryRefusalReason = (typeof REGISTRY_REFUSALS)[number];

export type RegistryRefusal = { reason: RegistryRefusalReason; message: string };

function refuse(reason: RegistryRefusalReason, message: string): RegistryRefusal {
  return { reason, message };
}

/** Why a new artist code cannot be added, or null when it can. */
export function checkNewArtistCode(
  registry: CodeRegistry,
  candidate: ArtistCodeEntry,
): RegistryRefusal | null {
  if (!ARTIST_CODE_PATTERN.test(candidate.code)) {
    return refuse(
      "invalid_code",
      `Artist code "${candidate.code}" must be 2 to 3 capital letters.`,
    );
  }
  if (registry.artists.some((entry) => entry.code === candidate.code)) {
    return refuse("code_taken", `Artist code ${candidate.code} is already used.`);
  }
  if (registry.artists.some((entry) => entry.zohoArtistId === candidate.zohoArtistId)) {
    return refuse("artist_already_coded", "This artist already has a code.");
  }
  return null;
}

/** Why a new collection code cannot be added, or null when it can. */
export function checkNewCollectionCode(
  registry: CodeRegistry,
  candidate: CollectionCodeEntry,
): RegistryRefusal | null {
  if (!COLLECTION_CODE_PATTERN.test(candidate.code)) {
    return refuse(
      "invalid_code",
      `Collection code "${candidate.code}" must be 2 to 4 capital letters or digits.`,
    );
  }
  if (!registry.artists.some((entry) => entry.code === candidate.artistCode)) {
    return refuse("unknown_artist", `Artist code ${candidate.artistCode} is not in the registry.`);
  }
  if (isRegisteredCollection(registry, candidate.artistCode, candidate.code)) {
    return refuse(
      "code_taken",
      `Collection code ${candidate.code} is already used for ${candidate.artistCode}.`,
    );
  }
  return null;
}

/** Why a new maker code cannot be added, or null when it can. */
export function checkNewMakerCode(
  registry: CodeRegistry,
  candidate: MakerCodeEntry,
): RegistryRefusal | null {
  if (candidate.code === GENERIC_MAKER_CODE) {
    return refuse("reserved_code", `${GENERIC_MAKER_CODE} is kept for items with no maker.`);
  }
  if (!MAKER_CODE_PATTERN.test(candidate.code)) {
    return refuse(
      "invalid_code",
      `Maker code "${candidate.code}" must be 2 to 4 capital letters or digits.`,
    );
  }
  if (isRegisteredMaker(registry, candidate.code)) {
    return refuse("code_taken", `Maker code ${candidate.code} is already used.`);
  }
  return null;
}

export function isRegisteredCollection(
  registry: CodeRegistry,
  artistCode: string,
  collectionCode: string,
): boolean {
  return registry.collections.some(
    (entry) => entry.artistCode === artistCode && entry.code === collectionCode,
  );
}

export function isRegisteredMaker(registry: CodeRegistry, makerCode: string): boolean {
  return registry.makers.some((entry) => entry.code === makerCode);
}

type Keyed<T> = { key: (entry: T) => string; label: string };

const ARTIST_KEY: Keyed<ArtistCodeEntry> = { key: (e) => e.code, label: "Artist code" };
const COLLECTION_KEY: Keyed<CollectionCodeEntry> = {
  key: (e) => `${e.artistCode}-${e.code}`,
  label: "Collection code",
};
const MAKER_KEY: Keyed<MakerCodeEntry> = { key: (e) => e.code, label: "Maker code" };

function sameEntry<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

function entryChanges<T extends object>(
  before: readonly T[],
  after: readonly T[],
  { key, label }: Keyed<T>,
): RegistryRefusal[] {
  const next = new Map(after.map((entry) => [key(entry), entry]));
  const refusals: RegistryRefusal[] = [];
  for (const entry of before) {
    const kept = next.get(key(entry));
    if (!kept) {
      refusals.push(refuse("entry_removed", `${label} ${key(entry)} cannot be removed.`));
    } else if (!sameEntry(entry, kept)) {
      refusals.push(refuse("entry_changed", `${label} ${key(entry)} cannot be renamed.`));
    }
  }
  return refusals;
}

/**
 * Every way `after` breaks the append-only rule against `before`: an entry removed (its code could
 * then be reused) or changed (renamed, or moved to another artist). Empty when `after` only adds.
 * New entries are checked with the `checkNew…` functions.
 */
export function registryChangeRefusals(
  before: CodeRegistry,
  after: CodeRegistry,
): RegistryRefusal[] {
  return [
    ...entryChanges(before.artists, after.artists, ARTIST_KEY),
    ...entryChanges(before.collections, after.collections, COLLECTION_KEY),
    ...entryChanges(before.makers, after.makers, MAKER_KEY),
  ];
}
