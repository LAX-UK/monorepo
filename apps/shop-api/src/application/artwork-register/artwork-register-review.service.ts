import {
  type ArtworkRegisterEntry,
  REOPEN_REFUSAL_MESSAGE,
  WHERE_IT_IS_CHIPS,
  canAcceptZohoConflict,
  catalogueGapsOf,
  deriveWhereItIs,
  isSoldInZoho,
  soldWhere,
  stockCodeIssuedByLaxIn,
  zohoModuleOf,
} from "@auction/artwork-register-contracts";
import {
  ADMIN_REGISTER_PAGE_SIZE,
  type AdminAuctionOfferAssessment,
  type AdminCatalogueChange,
  type AdminCatalogueCheckRun,
  type AdminRegisterAllItem,
  type AdminRegisterAllList,
  type AdminRegisterArtworkSummary,
  type AdminRegisterConflict,
  type AdminRegisterConflictList,
  type AdminRegisterCounts,
  type AdminRegisterDetail,
  type AdminRegisterLastCheck,
  type AdminRegisterNewList,
  type AdminRegisterQueueQuery,
  type AdminRegisterResolveBody,
  type AdminRegisterResolveResult,
  REGISTER_CONSIGNOR_LAX,
  REGISTER_CONSIGNOR_NONE,
  REGISTER_PLACE_VALUES,
} from "@auction/shop-contracts";
import type {
  ArtworkRegisterOverview,
  ArtworkRegisterQueue,
  ArtworkRegisterRecords,
  CatalogueRunReader,
  ConflictResolver,
  ListingRunReader,
  RegisterConflictRecord,
  RegisterConsignorCounts,
  RegisterConsignorScope,
  RegisterOverviewConsignor,
  RegisterOverviewFilter,
  RegisterOverviewRow,
  RegisterQueueFilter,
  SyncRunReader,
  ZohoCatalogueRunSummary,
} from "../ports/artwork-register-review.ports.js";
import type { LaxArtListingReader } from "../ports/offer-on-lax-art.ports.js";
import type { StaffNameReader } from "../ports/staff-name.reader.js";
import { DRAFT_PROBE, laxArtOfferBlockers } from "./lax-art-offer-blockers.js";
import { presentLocationRef } from "./location-ref.presenter.js";
import { presentRegisterEvent, staffIdsOf } from "./register-event.presenter.js";
import { presentWhereItIs } from "./where-it-is.presenter.js";

/** A gallery sale and whether Reopen waits for Zoho, in the words the API refuses it with. */
export function presentGallerySale(
  entry: ArtworkRegisterEntry,
): AdminRegisterDetail["gallerySale"] {
  return isSoldInZoho(entry.catalogueStatus)
    ? { reopen: "zoho_still_sold", reopenWaitReason: REOPEN_REFUSAL_MESSAGE.zoho_still_sold }
    : { reopen: "allowed", reopenWaitReason: null };
}

/** How much history one artwork's page shows. */
const HISTORY_LIMIT = 100;

export type ArtworkRegisterReviewDeps = {
  queue: ArtworkRegisterQueue;
  /** Every record with its place, for the All list. */
  overview: ArtworkRegisterOverview;
  register: ArtworkRegisterRecords;
  resolver: ConflictResolver;
  runs: SyncRunReader;
  /** The LAX listing LAX keeps on Zoho Products. */
  listingRuns: ListingRunReader;
  /** The catalogue-master sync's passes (dry run); absent where it is not wired. */
  catalogueRuns?: CatalogueRunReader;
  staffNames: StaffNameReader;
  /** Artworks Zoho says are sold that are still for sale; they wait in the same queue as conflicts. */
  soldAttention?: { countOpen(): Promise<number> };
  /** The lax art listing made from a record, for "Where it is". */
  listings: LaxArtListingReader;
  /** Where the lax art listing or Bid lot made from a record no longer matches Zoho. */
  catalogueChanges: { changesFor(entry: ArtworkRegisterEntry): Promise<AdminCatalogueChange[]> };
  /** Whether the record can be offered at auction, and the draft lot lax bid already holds. */
  auction: { assessRegister(registerId: string): Promise<AdminAuctionOfferAssessment> };
  now?: () => Date;
};

export type ResolveConflictOutcome =
  | { kind: "resolved"; result: AdminRegisterResolveResult }
  | {
      kind:
        | "not_found"
        | "already_resolved"
        | "cannot_accept_field"
        | "invalid_stock_code"
        | "stock_code_taken"
        | "code_issued_by_lax";
    };

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** A conflict's value as plain text: every LAX-owned field holds a short code or a name. */
function scalarOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}

function filterOf(query: AdminRegisterQueueQuery): RegisterQueueFilter {
  return {
    ...(query.artist ? { artistCode: query.artist } : {}),
    ...(query.missing ? { missing: query.missing } : {}),
  };
}

function overviewFilterOf(query: AdminRegisterQueueQuery): RegisterOverviewFilter {
  return {
    ...(query.artist ? { artistCode: query.artist } : {}),
    ...(query.place ? { place: query.place } : {}),
    ...(query.location ? { location: query.location } : {}),
    ...(query.consignor ? { consignor: query.consignor } : {}),
  };
}

/** A row's consignor; left out for a print, or a client the reader does not see. */
function consignorField(
  consignor: RegisterOverviewConsignor | null,
): Pick<AdminRegisterAllItem, "consignor"> {
  return consignor?.kind === "not_shown" ? {} : { consignor };
}

/** The Consignor filter's choices: no consignor set, LAX, then every client by name. */
function consignorChoices(
  counts: RegisterConsignorCounts,
): NonNullable<AdminRegisterAllList["consignors"]> {
  return [
    { value: REGISTER_CONSIGNOR_NONE, label: "Not set", count: counts.none },
    { value: REGISTER_CONSIGNOR_LAX, label: "LAX owns this work", count: counts.lax },
    ...counts.clients.map((client) => ({
      value: client.partyId,
      label: client.displayName,
      count: client.count,
    })),
  ];
}

/**
 * Where a record is, as far as the list can tell: the register's offer and a lax art draft. A
 * withdrawn offer keeps reading Withdrawn here; the record page ages it back to Not offered. A
 * draft lot in lax bid is not visible from Shop, so the record page is where it shows.
 */
function placeOf({
  entry,
  hasLaxArtDraft,
}: RegisterOverviewRow): AdminRegisterAllItem["whereItIs"] {
  const { key, chip } = deriveWhereItIs({ offer: entry.offer, now: new Date(0), hasLaxArtDraft });
  return { key, chip };
}

function pageOf(query: AdminRegisterQueueQuery) {
  const page = query.page ?? 1;
  return { page, limit: ADMIN_REGISTER_PAGE_SIZE, offset: (page - 1) * ADMIN_REGISTER_PAGE_SIZE };
}

export function presentArtworkSummary(entry: ArtworkRegisterEntry): AdminRegisterArtworkSummary {
  return {
    registerId: entry.id,
    zohoProductId: entry.zohoProductId,
    title: entry.title,
    artistName: entry.artist.name,
    artistCode: entry.artist.code,
    stockCode: entry.stockCode,
    kind: entry.kind,
    zohoModule: zohoModuleOf(entry),
    missing: catalogueGapsOf(entry),
    zohoModifiedAt: iso(entry.zohoModifiedAt),
  };
}

export function presentConflict(
  conflict: RegisterConflictRecord,
  stockCodeIssuedByLax = false,
): AdminRegisterConflict {
  return {
    conflictId: conflict.id,
    field: conflict.field,
    zohoValue: scalarOf(conflict.zohoValue),
    laxValue: scalarOf(conflict.laxValue),
    // "Accept Zoho's" only for a legacy stock code from Zoho; one LAX issued is kept (10.2).
    canAcceptZoho: canAcceptZohoConflict(conflict.field, { stockCodeIssuedByLax }),
    status: conflict.status,
    resolution: conflict.resolution,
    resolvedAt: iso(conflict.resolvedAt),
    zohoModifiedAt: conflict.zohoModifiedAt.toISOString(),
    detectedAt: conflict.detectedAt.toISOString(),
  };
}

/**
 * The From Zoho queue for lax admin: artworks that came in from Zoho and are not offered yet,
 * conflicts waiting for a decision, the latest nightly check, one artwork's record, and deciding
 * a conflict. Everything goes through the register's ports.
 */
export class ArtworkRegisterReviewService {
  constructor(private readonly deps: ArtworkRegisterReviewDeps) {}

  async listNew(query: AdminRegisterQueueQuery): Promise<AdminRegisterNewList> {
    const { page, limit, offset } = pageOf(query);
    const [held, artists, counts] = await Promise.all([
      this.deps.queue.listHeld(filterOf(query), { limit, offset }),
      this.deps.queue.listHeldArtists(),
      this.counts(),
    ]);
    return {
      items: held.entries.map(presentArtworkSummary),
      artists,
      total: held.total,
      page,
      pageSize: limit,
      counts,
    };
  }

  /**
   * The All tab. With `consignorScope` (the reader can read consignor agreements) each original
   * says who consigned it, and the Consignor filter's choices come with the page, for the clients
   * in that scope only; without it neither is sent, and the route refuses a consignor filter.
   */
  async listAll(
    query: AdminRegisterQueueQuery,
    options: { consignorScope?: RegisterConsignorScope } = {},
  ): Promise<AdminRegisterAllList> {
    const { page, limit, offset } = pageOf(query);
    const scope = options.consignorScope;
    const [all, artists, placeCounts, counts, consignorCounts] = await Promise.all([
      this.deps.overview.listAll(overviewFilterOf(query), { limit, offset }, query.sort, scope),
      this.deps.overview.listArtists(),
      this.deps.overview.countPlaces(query.artist),
      this.counts(),
      scope ? this.deps.overview.countConsignors(scope) : Promise.resolve(null),
    ]);
    return {
      items: all.rows.map((row) => ({
        ...presentArtworkSummary(row.entry),
        whereItIs: placeOf(row),
        location: row.location ? presentLocationRef(row.location) : null,
        zohoPrice: row.entry.zohoPrice ?? null,
        ...(scope ? consignorField(row.consignor) : {}),
      })),
      ...(consignorCounts ? { consignors: consignorChoices(consignorCounts) } : {}),
      artists,
      places: REGISTER_PLACE_VALUES.map((value) => ({
        value,
        label: WHERE_IT_IS_CHIPS[value].label,
        count: placeCounts[value],
      })),
      total: all.total,
      page,
      pageSize: limit,
      counts,
    };
  }

  async listConflicts(query: AdminRegisterQueueQuery): Promise<AdminRegisterConflictList> {
    const { page, limit, offset } = pageOf(query);
    const [queued, counts] = await Promise.all([
      this.deps.queue.listOpenConflicts(filterOf(query), { limit, offset }),
      this.counts(),
    ]);
    return {
      items: await Promise.all(
        queued.items.map(async ({ conflict, entry }) => ({
          conflict: presentConflict(
            conflict,
            conflict.field === "stockCode" &&
              (await this.deps.resolver.isStockCodeIssuedByLax(entry.id)),
          ),
          artwork: presentArtworkSummary(entry),
        })),
      ),
      total: queued.total,
      page,
      pageSize: limit,
      counts,
    };
  }

  async lastCheck(): Promise<AdminRegisterLastCheck> {
    const [run, counts, listing, catalogue] = await Promise.all([
      this.deps.runs.latestNightlyRun(),
      this.counts(),
      this.listingCheck(),
      this.catalogueCheck(),
    ]);
    const withCatalogue = catalogue ? { catalogue } : {};
    if (!run) return { counts, run: null, listing, ...withCatalogue };
    return {
      counts,
      listing,
      ...withCatalogue,
      run: {
        mode: run.mode,
        finishedAt: run.finishedAt.toISOString(),
        total: run.total,
        outcomes: run.byOutcome,
        skippedReasons: run.skippedReasons,
        gaps: run.gaps,
      },
    };
  }

  private async catalogueCheck(): Promise<AdminRegisterLastCheck["catalogue"]> {
    const reader = this.deps.catalogueRuns;
    if (!reader) return undefined;
    const [incremental, nightly] = await Promise.all([
      reader.latestRun("incremental"),
      reader.latestRun("nightly"),
    ]);
    return { incremental: presentCatalogueRun(incremental), nightly: presentCatalogueRun(nightly) };
  }

  private async listingCheck(): Promise<AdminRegisterLastCheck["listing"]> {
    const [run, failedDeliveries] = await Promise.all([
      this.deps.listingRuns.latestRun(),
      this.deps.listingRuns.countFailedDeliveries(),
    ]);
    return {
      failedDeliveries,
      run: run
        ? {
            mode: run.mode,
            finishedAt: run.finishedAt.toISOString(),
            checked: run.checked,
            changed: run.changed,
            unchanged: run.unchanged,
            failed: run.failed,
            failures: await Promise.all(run.failures.map((failure) => this.withPlace(failure))),
          }
        : null,
    };
  }

  /**
   * A Product deleted in Zoho keeps its LAX record, so say where that record is now. Nothing is
   * withdrawn for the deletion; staff decide from here.
   */
  private async withPlace<F extends { registerId: string; code: string }>(
    failure: F,
  ): Promise<F & { place?: string }> {
    if (failure.code !== "product_not_found") return failure;
    const entry = await this.deps.register.findById(failure.registerId);
    if (!entry) return failure;
    const { chip } = deriveWhereItIs({
      offer: entry.offer,
      now: (this.deps.now ?? (() => new Date()))(),
      hasLaxArtDraft: false,
    });
    return { ...failure, place: chip.label };
  }

  async get(registerId: string): Promise<AdminRegisterDetail | null> {
    const entry = await this.deps.register.findById(registerId);
    if (!entry) return null;
    const [conflicts, events, laxArt, auction, catalogueChanges] = await Promise.all([
      this.deps.queue.listConflictsFor(registerId),
      this.deps.register.listEvents(registerId, HISTORY_LIMIT),
      this.deps.listings.findByZohoProductId(entry.zohoProductId),
      this.deps.auction.assessRegister(registerId),
      this.deps.catalogueChanges.changesFor(entry).catch(() => []),
    ]);
    const names = await this.deps.staffNames.namesFor(staffIdsOf(events));
    return {
      registerId: entry.id,
      zohoProductId: entry.zohoProductId,
      stockCode: entry.stockCode,
      kind: entry.kind,
      zohoModule: zohoModuleOf(entry),
      title: entry.title,
      artistName: entry.artist.name,
      artistCode: entry.artist.code,
      medium: entry.medium,
      dimensions: entry.dimensions,
      year: entry.year,
      imageCount: entry.imageRefs.length,
      catalogueStatus: entry.catalogueStatus,
      zohoPrice: entry.zohoPrice ?? null,
      offerState: entry.offer.state,
      whereItIs: presentWhereItIs({
        entry,
        events,
        laxArt,
        bidDraft: auction.draftLot,
        now: (this.deps.now ?? (() => new Date()))(),
      }),
      laxArt,
      // The listing made from this record is the place; it does not block opening it again.
      offerBlockers: laxArt
        ? []
        : laxArtOfferBlockers(entry, DRAFT_PROBE).map(({ message, link }) => ({ message, link })),
      auctionBlockers: auction.blockers,
      catalogueChanges,
      missing: catalogueGapsOf(entry),
      zohoModifiedAt: iso(entry.zohoModifiedAt),
      createdAt: entry.createdAt.toISOString(),
      conflicts: conflicts.map((conflict) =>
        presentConflict(conflict, stockCodeIssuedByLaxIn(events)),
      ),
      // Newest first, as the page reads it.
      events: events.map((event) => presentRegisterEvent(event, names)).reverse(),
      gallerySale: soldWhere(entry.offer) === "gallery" ? presentGallerySale(entry) : null,
    };
  }

  /** Records the decision under the staff member's id; the history keeps who decided and when. */
  async resolve(input: {
    conflictId: string;
    body: AdminRegisterResolveBody;
    actorSubjectId: string;
  }): Promise<ResolveConflictOutcome> {
    const result = await this.deps.resolver.resolveConflict({
      conflictId: input.conflictId,
      resolution: input.body.resolution,
      resolvedBy: `staff:${input.actorSubjectId}`,
      now: (this.deps.now ?? (() => new Date()))(),
    });
    if (!result.ok) return { kind: result.reason };
    return {
      kind: "resolved",
      result: {
        registerId: result.conflict.registerId,
        conflict: presentConflict(
          result.conflict,
          await this.deps.resolver.isStockCodeIssuedByLax(result.conflict.registerId),
        ),
      },
    };
  }

  /** How many artworks wait in each queue, for the Overview. */
  async queueCounts(): Promise<AdminRegisterCounts> {
    return this.counts();
  }

  private async counts() {
    const [created, conflicts, sold] = await Promise.all([
      this.deps.queue.countHeld(),
      this.deps.queue.countOpenConflicts(),
      this.deps.soldAttention?.countOpen() ?? 0,
    ]);
    return { new: created, decisions: conflicts + sold };
  }
}

function presentCatalogueRun(run: ZohoCatalogueRunSummary | null): AdminCatalogueCheckRun | null {
  if (!run) return null;
  return {
    kind: run.kind,
    mode: run.mode,
    status: run.status,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    readProducts: run.readProducts,
    readPrintProducts: run.readPrintProducts,
    creditsRemaining: run.creditsRemaining,
    outcomes: run.byOutcome,
    reasons: run.reasons,
    wouldIssue: run.wouldIssue,
    oldestHoldAt: run.oldestHoldAt?.toISOString() ?? null,
    ...(run.flagsOutOfOrder ? { flagsOutOfOrder: run.flagsOutOfOrder } : {}),
    ...(run.fullPassPending
      ? {
          fullPassPending: {
            failures: run.fullPassPending.failures,
            retryAt: run.fullPassPending.retryAt.toISOString(),
          },
        }
      : {}),
  };
}
