import type {
  ArtworkRegisterEntry,
  CatalogueGap,
  LocationRef,
  RegisterConflictField,
} from "@auction/artwork-register-contracts";
import type { AdminRegisterAllSort, AdminRegisterPlace } from "@auction/shop-contracts";

/**
 * What the From Zoho queue needs from the artwork register. The register belongs to neither Shop
 * nor Bid; the container connects these ports to its repositories.
 */

export type RegisterConflictRecord = {
  id: string;
  registerId: string;
  field: RegisterConflictField;
  zohoValue: unknown;
  laxValue: unknown;
  status: "open" | "resolved";
  resolution: "kept_lax" | "accepted_zoho" | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  zohoModifiedAt: Date;
  detectedAt: Date;
};

export type RegisterEventRecord = {
  id: string;
  registerId: string;
  type: string;
  /** `zoho`, `system`, or `staff:<user id>`. */
  actor: string;
  payload: Record<string, unknown>;
  createdAt: Date;
};

/** Narrows a queue by the artist part of the stock code and by one missing part. */
export type RegisterQueueFilter = { artistCode?: string; missing?: CatalogueGap };
export type RegisterQueuePage = { limit: number; offset: number };
export type QueuedConflictRecord = {
  conflict: RegisterConflictRecord;
  entry: ArtworkRegisterEntry;
};

export interface ArtworkRegisterQueue {
  /** Held records, newest Zoho edit first; `total` counts every match. */
  listHeld(
    filter: RegisterQueueFilter,
    page: RegisterQueuePage,
  ): Promise<{ entries: ArtworkRegisterEntry[]; total: number }>;
  /** Open conflicts with their artwork, oldest first. */
  listOpenConflicts(
    filter: RegisterQueueFilter,
    page: RegisterQueuePage,
  ): Promise<{ items: QueuedConflictRecord[]; total: number }>;
  listConflictsFor(registerId: string): Promise<RegisterConflictRecord[]>;
  countHeld(): Promise<number>;
  countOpenConflicts(): Promise<number>;
  listHeldArtists(): Promise<{ code: string; name: string; count: number }[]>;
}

/**
 * Narrows the All list by artist, by where the artwork is offered and by where it physically is
 * (a location id, or `none` for no location recorded).
 */
export type RegisterOverviewFilter = {
  artistCode?: string;
  place?: AdminRegisterPlace;
  location?: string;
  /**
   * Who consigned the work: a client's party id, `lax`, or `none` for no consignor set. Matches
   * originals only, since a print has no consignor.
   */
  consignor?: string;
};

/**
 * Who consigned a record, with the client's name. `not_shown`: a print, which has no consignor,
 * or a client outside the reader's {@link RegisterConsignorScope}.
 */
export type RegisterOverviewConsignor =
  | { kind: "client"; partyId: string; displayName: string }
  | { kind: "lax" }
  | { kind: "not_shown" };

/**
 * Whose consignors a reader sees on the All list, as on the client pages: every client, or only
 * the clients assigned to one broker.
 */
export type RegisterConsignorScope =
  | { kind: "all" }
  | { kind: "assigned"; brokerSubjectId: string };

/** How many originals each consignor has, for the Consignor filter. */
export type RegisterConsignorCounts = {
  none: number;
  lax: number;
  /** Every client consignor in the reader's scope, by name. */
  clients: { partyId: string; displayName: string; count: number }[];
};

/**
 * The All list's order across every page: by Zoho's price, lowest or highest first. A price of
 * zero reads as unset, as everywhere else; unpriced works come last in both directions.
 */
export type RegisterOverviewSort = AdminRegisterAllSort;

export type RegisterOverviewRow = {
  entry: ArtworkRegisterEntry;
  /** A lax.art listing made from the record that buyers cannot see yet. */
  hasLaxArtDraft: boolean;
  /** Where the artwork physically is: its latest move; null when none is recorded. */
  location: LocationRef | null;
  /** Who consigned the work: its latest consignor link; null when none is set on an original. */
  consignor: RegisterOverviewConsignor | null;
};

/**
 * Every record, whatever its state, with what the register alone cannot say: whether a lax.art
 * draft exists. The register belongs to neither product; the draft is Shop's, so Shop reads both.
 */
export interface ArtworkRegisterOverview {
  /**
   * Newest Zoho edit first, or in `sort`'s order; ties by id, so pages never overlap. `total`
   * counts every match, not just this page. A client consignor outside `consignorScope` (every
   * client when absent) reads as `not_shown`.
   */
  listAll(
    filter: RegisterOverviewFilter,
    page: RegisterQueuePage,
    sort?: RegisterOverviewSort,
    consignorScope?: RegisterConsignorScope,
  ): Promise<{ rows: RegisterOverviewRow[]; total: number }>;
  /** The artists with records, for the artist filter, by name. */
  listArtists(): Promise<{ code: string; name: string; count: number }[]>;
  /** How many records are in each place, for one artist's records when `artistCode` is given. */
  countPlaces(artistCode?: string): Promise<Record<AdminRegisterPlace, number>>;
  /**
   * How many originals have no consignor, LAX, and each client in `consignorScope`, for the
   * Consignor filter.
   */
  countConsignors(consignorScope: RegisterConsignorScope): Promise<RegisterConsignorCounts>;
}

export interface ArtworkRegisterRecords {
  findById(id: string): Promise<ArtworkRegisterEntry | null>;
  listEvents(registerId: string, limit: number): Promise<RegisterEventRecord[]>;
}

export type ResolveConflictCommand = {
  conflictId: string;
  resolution: "kept_lax" | "accepted_zoho";
  /** `staff:<user id>`. */
  resolvedBy: string;
  now: Date;
};

export interface ConflictResolver {
  resolveConflict(input: ResolveConflictCommand): Promise<
    | { ok: true; conflict: RegisterConflictRecord }
    | {
        ok: false;
        reason:
          | "not_found"
          | "already_resolved"
          | "cannot_accept_field"
          | "invalid_stock_code"
          | "stock_code_taken"
          | "code_issued_by_lax";
      }
  >;
  /** True when LAX issued the record's stock code: "Accept Zoho's" is then not offered (10.2). */
  isStockCodeIssuedByLax(registerId: string): Promise<boolean>;
}

export type SyncRunSummary = {
  mode: "dry_run" | "live";
  finishedAt: Date;
  total: number;
  byOutcome: {
    create: number;
    update: number;
    conflict: number;
    unchanged: number;
    stale: number;
    skipped: number;
  };
  skippedReasons: { reason: string; count: number }[];
  gaps: { gap: string; count: number }[];
};

type CatalogueModule = "Products" | "Print_Products";
type CatalogueOutcomeCounts = Record<
  "create" | "update" | "unchanged" | "hold" | "skipped" | "stale",
  number
>;

/** One pass of the catalogue-master sync (dry run), as its store summarises it. */
export type ZohoCatalogueRunSummary = {
  runId: string;
  kind: "incremental" | "nightly";
  mode: "dry_run" | "live";
  status: "running" | "finished" | "stopped_credit_floor" | "scope_missing" | "failed";
  startedAt: Date;
  finishedAt: Date | null;
  readProducts: number;
  readPrintProducts: number;
  creditsRemaining: number | null;
  byOutcome: Record<CatalogueModule, CatalogueOutcomeCounts>;
  reasons: {
    module: CatalogueModule;
    outcome: "skipped" | "hold";
    reason: string;
    count: number;
  }[];
  wouldIssue: {
    module: CatalogueModule;
    zohoRecordId: string;
    title: string | null;
    code: string;
  }[];
  oldestHoldAt: Date | null;
  /** Live: records LAX Shop refused because `PRINT_CATALOGUE_MASTER` is still `lax`; absent when none. */
  flagsOutOfOrder?: number;
  /**
   * Live: the allow-list's full pass waits after full passes that failed or stopped in a row, so
   * this check ran incremental; absent otherwise.
   */
  fullPassPending?: { failures: number; retryAt: Date };
};

/** The catalogue-master sync's passes (dry run), as LAX Admin's Last check reads them. */
export interface CatalogueRunReader {
  latestRun(kind: "incremental" | "nightly"): Promise<ZohoCatalogueRunSummary | null>;
}

export interface SyncRunReader {
  /** The newest nightly pass, or null before the first one. */
  latestNightlyRun(): Promise<SyncRunSummary | null>;
}

export type ListingRunSummary = {
  mode: "dry_run" | "live";
  finishedAt: Date;
  checked: number;
  changed: number;
  unchanged: number;
  failed: number;
  failures: { registerId: string; stockCode?: string; code: string }[];
};

/** The LAX listing on Zoho Products: the newest nightly pass and the writes that gave up. */
export interface ListingRunReader {
  latestRun(): Promise<ListingRunSummary | null>;
  countFailedDeliveries(): Promise<number>;
}
