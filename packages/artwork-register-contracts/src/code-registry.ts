import { GENERIC_MAKER_CODE, MAKER_CODE_PATTERN } from "./object-stock-code.js";
import { ARTIST_CODE_PATTERN, COLLECTION_CODE_PATTERN, parseStockCode } from "./stock-code.js";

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

/** A register row the backfill reads: a stock code already issued, and the artist it names. */
export type RegistryBackfillRow = {
  stockCode: string;
  artistZohoId: string | null;
  artistName: string;
};

export const REGISTRY_BACKFILL_PROBLEMS = [
  /** The stock code is not in the LAX shape at all. */
  "stock_code_unreadable",
  /** The artist part is not 2 to 3 capital letters (a legacy code). */
  "artist_code_non_conforming",
  /** The collection part is not 2 to 4 capitals or digits (a legacy code). */
  "collection_code_non_conforming",
  /** The register names no Zoho `Artists` record for the code. */
  "artist_not_in_zoho",
  /** One Zoho artist appears under two artist codes; the first (by code) is kept. */
  "artist_has_several_codes",
  /** One artist code appears on two Zoho artists; the first (by code) is kept. */
  "artist_code_on_several_artists",
  /** The registry already holds this code for something else (append-only: never changed). */
  "registry_refused",
] as const;
export type RegistryBackfillProblem = (typeof REGISTRY_BACKFILL_PROBLEMS)[number];

export type RegistryBackfillPlan = {
  /** Entries to add: every one passes the `checkNew…` rules against the registry and each other. */
  add: CodeRegistry;
  /** One line per stock code (or code part) the backfill leaves out, for staff to look at. */
  problems: { stockCode: string; problem: RegistryBackfillProblem; detail: string }[];
};

/**
 * The registry backfill (design 10.2, PR 3b): every artist code and every artist and collection
 * pair already issued in the register, added to the stored registry. Append-only and idempotent: an
 * entry the registry already holds is left alone, so a second run adds nothing. Codes that do not
 * conform to the owners' patterns (legacy codes) are reported, never added, because LAX must not
 * issue new numbers under them. Pure: the caller reads the register and the registry and writes.
 */
export function planRegistryBackfill(
  rows: readonly RegistryBackfillRow[],
  registry: CodeRegistry,
): RegistryBackfillPlan {
  const problems: RegistryBackfillPlan["problems"] = [];
  const artists: ArtistCodeEntry[] = [];
  const collections: CollectionCodeEntry[] = [];
  let working: CodeRegistry = registry;
  const sorted = [...rows].sort((a, b) => a.stockCode.localeCompare(b.stockCode));
  const reported = new Set<string>();
  const report = (stockCode: string, problem: RegistryBackfillProblem, detail: string) => {
    const key = `${problem}:${detail}`;
    if (reported.has(key)) return;
    reported.add(key);
    problems.push({ stockCode, problem, detail });
  };
  for (const row of sorted) {
    const parts = parseStockCode(row.stockCode);
    if (!parts) {
      report(row.stockCode, "stock_code_unreadable", row.stockCode);
      continue;
    }
    // A Bid item's code holds a category and a maker, not an artist and a collection: makers come
    // only from the maker registry, which an Administrator keeps (PR 5).
    if (parts.kind === "object") continue;
    if (!ARTIST_CODE_PATTERN.test(parts.artist)) {
      report(row.stockCode, "artist_code_non_conforming", parts.artist);
      continue;
    }
    if (!COLLECTION_CODE_PATTERN.test(parts.second)) {
      report(row.stockCode, "collection_code_non_conforming", `${parts.artist}-${parts.second}`);
      continue;
    }
    const known = working.artists.find((a) => a.code === parts.artist);
    if (!known) {
      if (!row.artistZohoId) {
        report(row.stockCode, "artist_not_in_zoho", parts.artist);
        continue;
      }
      const coded = working.artists.find((a) => a.zohoArtistId === row.artistZohoId);
      if (coded) {
        report(
          row.stockCode,
          "artist_has_several_codes",
          `${row.artistZohoId}: ${coded.code}, ${parts.artist}`,
        );
        continue;
      }
      const entry = { code: parts.artist, zohoArtistId: row.artistZohoId, name: row.artistName };
      const refusal = checkNewArtistCode(working, entry);
      if (refusal) {
        report(row.stockCode, "registry_refused", refusal.message);
        continue;
      }
      artists.push(entry);
      working = { ...working, artists: [...working.artists, entry] };
    } else if (row.artistZohoId && known.zohoArtistId !== row.artistZohoId) {
      report(
        row.stockCode,
        "artist_code_on_several_artists",
        `${parts.artist}: ${known.zohoArtistId}, ${row.artistZohoId}`,
      );
      continue;
    }
    if (isRegisteredCollection(working, parts.artist, parts.second)) continue;
    const collection = { artistCode: parts.artist, code: parts.second, name: parts.second };
    const refusal = checkNewCollectionCode(working, collection);
    if (refusal) {
      report(row.stockCode, "registry_refused", refusal.message);
      continue;
    }
    collections.push(collection);
    working = { ...working, collections: [...working.collections, collection] };
  }
  return { add: { artists, collections, makers: [] }, problems };
}

/**
 * The registry codes are checked against: the stored registry together with what the backfill
 * would add to it from the register's stock codes now (`planRegistryBackfill`). Before the backfill
 * has stored anything, `stored` is empty and this is the registry derived from the register. The
 * catalogue sync and LAX Admin both check against this, so a code already printed on issued stock
 * codes is never given to anything else.
 */
export function effectiveCodeRegistry(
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
 * Artist codes, and artist and collection pairs (`MP-GAC`), already printed on a stock code in the
 * register, whether or not the backfill could add them (a code on two artists, or on an artist with
 * no Zoho record, is still issued). A new entry may never take one of these.
 */
export function issuedRegistryCodes(rows: readonly RegistryBackfillRow[]): {
  artists: ReadonlySet<string>;
  collections: ReadonlySet<string>;
} {
  const artists = new Set<string>();
  const collections = new Set<string>();
  for (const row of rows) {
    const parts = parseStockCode(row.stockCode);
    if (!parts) continue;
    artists.add(parts.artist);
    collections.add(`${parts.artist}-${parts.second}`);
  }
  return { artists, collections };
}
