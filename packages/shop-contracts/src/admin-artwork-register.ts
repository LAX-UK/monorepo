import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";
import { AdminCatalogueChangeSchema } from "./admin-catalogue-change.js";
import { AdminConsignorSchema } from "./admin-consignor-agreement.js";
import {
  AdminLaxArtListingSchema,
  AdminLaxArtOfferBlockerSchema,
} from "./admin-offer-on-lax-art.js";
import { AdminLocationRefSchema } from "./admin-stock-location.js";
import { AdminWhereItIsSchema } from "./admin-where-it-is.js";

/**
 * The places the All tab can filter by, in the order the filter lists them. A draft lot in LAX Bid
 * is not among them: that draft lives in LAX Bid, so only the record page can show it.
 */
export const REGISTER_PLACE_VALUES = [
  "not_offered",
  "draft_lax_art",
  "lax_art",
  "bid_sale",
  "private_sale",
  "withdrawn",
  "sold",
] as const;
const PlaceSchema = Type.Union(REGISTER_PLACE_VALUES.map((place) => Type.Literal(place)));

/** What a record can still lack before it is offered anywhere. */
export const REGISTER_GAP_VALUES = ["image", "size", "medium"] as const;
const GapSchema = Type.Union(REGISTER_GAP_VALUES.map((gap) => Type.Literal(gap)));

export const ADMIN_REGISTER_PAGE_SIZE = 25;

/**
 * The All tab's orders besides the default (newest Zoho edit first): by Zoho's price, lowest or
 * highest first. Works Zoho has not priced come last either way, so staff can page to them.
 */
export const REGISTER_ALL_SORT_VALUES = ["zohoPrice", "-zohoPrice"] as const;
export type AdminRegisterAllSort = (typeof REGISTER_ALL_SORT_VALUES)[number];

/** The All tab's location filter value for artworks with no location recorded. */
export const REGISTER_LOCATION_NONE = "none";

/** The All tab's consignor filter values besides a client's party id. */
export const REGISTER_CONSIGNOR_NONE = "none";
export const REGISTER_CONSIGNOR_LAX = "lax";

/** One artwork in the register, as the queues list it. */
export const AdminRegisterArtworkSummarySchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
  /** The Zoho Product, for "Open in Zoho". */
  zohoProductId: Type.String(),
  title: Type.String(),
  artistName: Type.String(),
  artistCode: Type.String(),
  stockCode: Type.String(),
  kind: Type.Union([Type.Literal("original"), Type.Literal("print"), Type.Literal("object")]),
  /** The Zoho module the record lives in, for "Open in Zoho". */
  zohoModule: Type.Union([Type.Literal("Products"), Type.Literal("Print_Products")]),
  missing: Type.Array(GapSchema),
  /** When Zoho last changed the Product. */
  zohoModifiedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
});

export const AdminRegisterQueueQuerySchema = Type.Object({
  /** The artist part of the stock code. */
  artist: Type.Optional(Type.String({ minLength: 1, maxLength: 20 })),
  missing: Type.Optional(GapSchema),
  /** The All tab only: where the artwork is. */
  place: Type.Optional(PlaceSchema),
  /**
   * The All tab only: where the artwork physically is, by location id, or `none` for artworks
   * whose location is not recorded.
   */
  location: Type.Optional(
    Type.Union([Type.String({ format: "uuid" }), Type.Literal(REGISTER_LOCATION_NONE)]),
  ),
  /**
   * The All tab only, for people who can read consignor agreements: who consigned the work, by
   * client party id, `lax` for works LAX owns, or `none` for works with no consignor set.
   */
  consignor: Type.Optional(
    Type.Union([
      Type.String({ format: "uuid" }),
      Type.Literal(REGISTER_CONSIGNOR_LAX),
      Type.Literal(REGISTER_CONSIGNOR_NONE),
    ]),
  ),
  /** The All tab only: the order of the rows across every page (newest Zoho edit when absent). */
  sort: Type.Optional(Type.Union(REGISTER_ALL_SORT_VALUES.map((sort) => Type.Literal(sort)))),
  page: Type.Optional(Type.Integer({ minimum: 1, maximum: 10000 })),
});

const QueueCountsSchema = Type.Object({
  new: Type.Integer({ minimum: 0 }),
  decisions: Type.Integer({ minimum: 0 }),
});

const PagingSchema = {
  total: Type.Integer({ minimum: 0 }),
  page: Type.Integer({ minimum: 1 }),
  pageSize: Type.Integer({ minimum: 1 }),
  /** Both queues, before the artist and missing filters. */
  counts: QueueCountsSchema,
};

export const AdminRegisterNewListSchema = Type.Object({
  items: Type.Array(AdminRegisterArtworkSummarySchema),
  artists: Type.Array(
    Type.Object({ code: Type.String(), name: Type.String(), count: Type.Integer() }),
  ),
  ...PagingSchema,
});

/**
 * One artwork in the All tab: the summary, where it is offered, as the record draws it, and
 * where it physically is (null when no location is recorded).
 */
export const AdminRegisterAllItemSchema = Type.Composite([
  AdminRegisterArtworkSummarySchema,
  Type.Object({
    whereItIs: Type.Pick(AdminWhereItIsSchema, ["key", "chip"]),
    location: Type.Union([AdminLocationRefSchema, Type.Null()]),
    /** Zoho's price in pounds ("250.00"); null when Zoho has none. Information only. */
    zohoPrice: Type.Union([Type.String(), Type.Null()]),
    /**
     * Who consigned the work (null: not set). Only for people who can read consignor agreements;
     * left out for everyone else, for a print, and for a client outside the reader's client scope
     * (a broker reads the clients assigned to them).
     */
    consignor: Type.Optional(Type.Union([AdminConsignorSchema, Type.Null()])),
  }),
]);

export const AdminRegisterAllListSchema = Type.Object({
  items: Type.Array(AdminRegisterAllItemSchema),
  /** Every artist with a record, for the artist filter. */
  artists: Type.Array(
    Type.Object({ code: Type.String(), name: Type.String(), count: Type.Integer() }),
  ),
  /** Each place with its words and how many records are there, for the Where it is filter. */
  places: Type.Array(
    Type.Object({ value: PlaceSchema, label: Type.String(), count: Type.Integer() }),
  ),
  /**
   * The Consignor filter's choices with how many originals each has: no consignor set (`none`),
   * LAX (`lax`), then every client consignor in the reader's client scope by name. Only for people
   * who can read consignor agreements.
   */
  consignors: Type.Optional(
    Type.Array(Type.Object({ value: Type.String(), label: Type.String(), count: Type.Integer() })),
  ),
  ...PagingSchema,
});

/** The two queues' sizes, for the Overview. */
export const AdminRegisterCountsSchema = QueueCountsSchema;

const ConflictFieldSchema = Type.Union([
  Type.Literal("stockCode"),
  Type.Literal("kind"),
  Type.Literal("sourceOriginalId"),
  Type.Literal("offerState"),
  Type.Literal("catalogueStatus"),
]);
const ConflictResolutionSchema = Type.Union([
  Type.Literal("kept_lax"),
  Type.Literal("accepted_zoho"),
]);
const ScalarSchema = Type.Union([Type.String(), Type.Null()]);

export const AdminRegisterConflictSchema = Type.Object({
  conflictId: Type.String({ format: "uuid" }),
  field: ConflictFieldSchema,
  zohoValue: ScalarSchema,
  laxValue: ScalarSchema,
  /** Whether Zoho's value can be taken over. Where an artwork is offered is set in LAX only. */
  canAcceptZoho: Type.Boolean(),
  status: Type.Union([Type.Literal("open"), Type.Literal("resolved")]),
  resolution: Type.Union([ConflictResolutionSchema, Type.Null()]),
  resolvedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  /** When Zoho made the change that caused it. */
  zohoModifiedAt: Type.String({ format: "date-time" }),
  detectedAt: Type.String({ format: "date-time" }),
});

export const AdminRegisterConflictItemSchema = Type.Object({
  conflict: AdminRegisterConflictSchema,
  artwork: AdminRegisterArtworkSummarySchema,
});

export const AdminRegisterConflictListSchema = Type.Object({
  items: Type.Array(AdminRegisterConflictItemSchema),
  ...PagingSchema,
});

const CatalogueOutcomeCountsSchema = Type.Object({
  create: Type.Integer({ minimum: 0 }),
  update: Type.Integer({ minimum: 0 }),
  unchanged: Type.Integer({ minimum: 0 }),
  hold: Type.Integer({ minimum: 0 }),
  skipped: Type.Integer({ minimum: 0 }),
  stale: Type.Integer({ minimum: 0 }),
});

const CatalogueModuleSchema = Type.Union([
  Type.Literal("Products"),
  Type.Literal("Print_Products"),
]);

/**
 * One pass of the Zoho catalogue-master sync (originals and print runs). Dry run only until the
 * flip: its counts say what LAX would do, and nothing was applied.
 */
export const AdminCatalogueCheckRunSchema = Type.Object({
  kind: Type.Union([Type.Literal("incremental"), Type.Literal("nightly")]),
  mode: Type.Union([Type.Literal("dry_run"), Type.Literal("live")]),
  status: Type.Union([
    Type.Literal("running"),
    Type.Literal("finished"),
    Type.Literal("stopped_credit_floor"),
    Type.Literal("scope_missing"),
    Type.Literal("failed"),
  ]),
  startedAt: Type.String({ format: "date-time" }),
  finishedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  readProducts: Type.Integer({ minimum: 0 }),
  readPrintProducts: Type.Integer({ minimum: 0 }),
  creditsRemaining: Type.Union([Type.Integer(), Type.Null()]),
  outcomes: Type.Object({
    Products: CatalogueOutcomeCountsSchema,
    Print_Products: CatalogueOutcomeCountsSchema,
  }),
  /** Why records were skipped or would be held, most common first. */
  reasons: Type.Array(
    Type.Object({
      module: CatalogueModuleSchema,
      outcome: Type.Union([Type.Literal("skipped"), Type.Literal("hold")]),
      reason: Type.String(),
      count: Type.Integer({ minimum: 0 }),
    }),
  ),
  /** The codes LAX would issue (stock codes for originals, `LAX_Run_Ref` for runs), at most 50. */
  wouldIssue: Type.Array(
    Type.Object({
      module: CatalogueModuleSchema,
      zohoRecordId: Type.String(),
      title: Type.Union([Type.String(), Type.Null()]),
      code: Type.String(),
    }),
  ),
  oldestHoldAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  /**
   * Live: records LAX Shop refused because shop-api is still on `PRINT_CATALOGUE_MASTER=lax` while
   * the worker is live (flags out of order). Nothing was applied; absent when none.
   */
  flagsOutOfOrder: Type.Optional(Type.Integer({ minimum: 1 })),
  /**
   * Live: the allow-list's full pass waits after full passes that failed or stopped in a row, so
   * this check ran incremental; the next full pass runs at `retryAt` or at night. Absent otherwise.
   */
  fullPassPending: Type.Optional(
    Type.Object({
      failures: Type.Integer({ minimum: 1 }),
      retryAt: Type.String({ format: "date-time" }),
    }),
  ),
});

export const AdminRegisterLastCheckSchema = Type.Object({
  counts: QueueCountsSchema,
  /** Null before the first nightly check has run. */
  run: Type.Union([
    Type.Object({
      mode: Type.Union([Type.Literal("dry_run"), Type.Literal("live")]),
      finishedAt: Type.String({ format: "date-time" }),
      total: Type.Integer({ minimum: 0 }),
      outcomes: Type.Object({
        create: Type.Integer(),
        update: Type.Integer(),
        conflict: Type.Integer(),
        unchanged: Type.Integer(),
        stale: Type.Integer(),
        skipped: Type.Integer(),
      }),
      skippedReasons: Type.Array(Type.Object({ reason: Type.String(), count: Type.Integer() })),
      gaps: Type.Array(Type.Object({ gap: Type.String(), count: Type.Integer() })),
    }),
    Type.Null(),
  ]),
  /** The other direction: the LAX listing LAX keeps on each Zoho Product. */
  listing: Type.Object({
    /** Null before the first nightly pass. */
    run: Type.Union([
      Type.Object({
        mode: Type.Union([Type.Literal("dry_run"), Type.Literal("live")]),
        finishedAt: Type.String({ format: "date-time" }),
        checked: Type.Integer({ minimum: 0 }),
        /** Corrected in Zoho, or in a dry run, would have been. */
        changed: Type.Integer({ minimum: 0 }),
        unchanged: Type.Integer({ minimum: 0 }),
        failed: Type.Integer({ minimum: 0 }),
        /** The first failures; `failed` holds the count. */
        failures: Type.Array(
          Type.Object({
            registerId: Type.String(),
            stockCode: Type.Optional(Type.String()),
            code: Type.String(),
            /** Where the record is in LAX now, for a Product deleted in Zoho. */
            place: Type.Optional(Type.String()),
          }),
        ),
      }),
      Type.Null(),
    ]),
    /** Status and listing writes that gave up after their retries, waiting for a person. */
    failedDeliveries: Type.Integer({ minimum: 0 }),
  }),
  /**
   * The catalogue-master sync (originals and print runs, dry run): its newest 15-minute check and
   * nightly pass. Absent where the reader is not wired; each is null before its first pass.
   */
  catalogue: Type.Optional(
    Type.Object({
      incremental: Type.Union([AdminCatalogueCheckRunSchema, Type.Null()]),
      nightly: Type.Union([AdminCatalogueCheckRunSchema, Type.Null()]),
    }),
  ),
});

export const AdminRegisterEventSchema = Type.Object({
  id: Type.String({ format: "uuid" }),
  type: Type.String(),
  /** `zoho`, `system` or `staff`. */
  actor: Type.Union([Type.Literal("zoho"), Type.Literal("system"), Type.Literal("staff")]),
  /** The staff member's name, when the actor is staff and a name is known. */
  actorName: Type.Union([Type.String(), Type.Null()]),
  payload: Type.Record(Type.String(), Type.Unknown()),
  createdAt: Type.String({ format: "date-time" }),
});

export const AdminRegisterParamsSchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
});

export const AdminRegisterDetailSchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
  zohoProductId: Type.String(),
  stockCode: Type.String(),
  kind: Type.Union([Type.Literal("original"), Type.Literal("print"), Type.Literal("object")]),
  /** The Zoho module the record lives in, for "Open in Zoho". */
  zohoModule: Type.Union([Type.Literal("Products"), Type.Literal("Print_Products")]),
  title: Type.String(),
  artistName: Type.String(),
  artistCode: Type.String(),
  medium: Type.Union([Type.String(), Type.Null()]),
  dimensions: Type.Union([Type.String(), Type.Null()]),
  year: Type.Union([Type.Integer(), Type.Null()]),
  imageCount: Type.Integer({ minimum: 0 }),
  catalogueStatus: Type.Union([Type.String(), Type.Null()]),
  /** Zoho's price in pounds ("250.00"), shown beside the LAX price; null when Zoho has none. Information only. */
  zohoPrice: Type.Union([Type.String(), Type.Null()]),
  offerState: Type.String(),
  /** Where it is, drawn the same on every page (see `deriveWhereItIs`). */
  whereItIs: AdminWhereItIsSchema,
  /** The lax.art listing made from this record; null when there is none. */
  laxArt: Type.Union([AdminLaxArtListingSchema, Type.Null()]),
  /** Why it cannot go on lax.art now, most important first; empty when it can. */
  offerBlockers: Type.Array(AdminLaxArtOfferBlockerSchema),
  /** Where the lax.art listing or Bid lot made from this record no longer matches Zoho; empty when none differ. */
  catalogueChanges: Type.Array(AdminCatalogueChangeSchema),
  /** Why it cannot be offered at auction now, most important first; empty when it can. */
  auctionBlockers: Type.Array(AdminLaxArtOfferBlockerSchema),
  missing: Type.Array(GapSchema),
  zohoModifiedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  createdAt: Type.String({ format: "date-time" }),
  conflicts: Type.Array(AdminRegisterConflictSchema),
  events: Type.Array(AdminRegisterEventSchema),
  /**
   * A sale made in the gallery (Zoho said Sold), and whether an Administrator may reopen it now:
   * `zoho_still_sold` until the Status is changed in Zoho, with `reopenWaitReason` in the words
   * the API refuses Reopen with (null when Reopen is allowed). Null for anything else.
   */
  gallerySale: Type.Union([
    Type.Object({
      reopen: Type.Union([Type.Literal("allowed"), Type.Literal("zoho_still_sold")]),
      reopenWaitReason: Type.Union([Type.String(), Type.Null()]),
    }),
    Type.Null(),
  ]),
});

export const ADMIN_REGISTER_REOPEN_REASON_MAX_LENGTH = 500;

export const AdminRegisterReopenBodySchema = Type.Object({
  reason: Type.String({ minLength: 1, maxLength: ADMIN_REGISTER_REOPEN_REASON_MAX_LENGTH }),
});

export const AdminRegisterReopenResultSchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
  offerState: Type.Literal("held"),
});

/** The restricted values a clearance can be for (`Restricted_Material` other than None). */
export const ADMIN_RESTRICTED_MATERIAL_VALUES = [
  "Ivory",
  "Tortoiseshell",
  "Other CITES",
  "Unknown",
] as const;
export const ADMIN_RESTRICTED_CLEARANCE_REASON_MAX_LENGTH = 500;

/**
 * An Administrator clears a Bid item's restricted material for the value staff saw (zoho-catalogue
 * master 9.7). Refused with 409 when Zoho's value is no longer that one.
 */
export const AdminRestrictedMaterialClearanceBodySchema = Type.Object(
  {
    material: Type.Union(ADMIN_RESTRICTED_MATERIAL_VALUES.map((value) => Type.Literal(value))),
    reason: Type.String({ minLength: 1, maxLength: ADMIN_RESTRICTED_CLEARANCE_REASON_MAX_LENGTH }),
  },
  { additionalProperties: false },
);

export const AdminRestrictedMaterialClearanceResultSchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
  restrictedMaterial: Type.String(),
  cleared: Type.String(),
});

export type AdminRestrictedMaterialClearanceBody = Static<
  typeof AdminRestrictedMaterialClearanceBodySchema
>;
export type AdminRestrictedMaterialClearanceResult = Static<
  typeof AdminRestrictedMaterialClearanceResultSchema
>;

export type AdminRegisterReopenBody = Static<typeof AdminRegisterReopenBodySchema>;
export type AdminRegisterReopenResult = Static<typeof AdminRegisterReopenResultSchema>;

export const AdminRegisterConflictParamsSchema = Type.Object({
  conflictId: Type.String({ format: "uuid" }),
});

export const AdminRegisterResolveBodySchema = Type.Object({
  resolution: ConflictResolutionSchema,
});

export const AdminRegisterResolveResultSchema = Type.Object({
  registerId: Type.String({ format: "uuid" }),
  conflict: AdminRegisterConflictSchema,
});

export type AdminRegisterGap = (typeof REGISTER_GAP_VALUES)[number];
export type AdminRegisterArtworkSummary = Static<typeof AdminRegisterArtworkSummarySchema>;
export type AdminRegisterQueueQuery = Static<typeof AdminRegisterQueueQuerySchema>;
export type AdminRegisterNewList = Static<typeof AdminRegisterNewListSchema>;
export type AdminRegisterPlace = (typeof REGISTER_PLACE_VALUES)[number];
export type AdminRegisterAllItem = Static<typeof AdminRegisterAllItemSchema>;
export type AdminRegisterAllList = Static<typeof AdminRegisterAllListSchema>;
export type AdminRegisterCounts = Static<typeof AdminRegisterCountsSchema>;
export type AdminRegisterConflict = Static<typeof AdminRegisterConflictSchema>;
export type AdminRegisterConflictItem = Static<typeof AdminRegisterConflictItemSchema>;
export type AdminRegisterConflictList = Static<typeof AdminRegisterConflictListSchema>;
export type AdminRegisterLastCheck = Static<typeof AdminRegisterLastCheckSchema>;
export type AdminCatalogueCheckRun = Static<typeof AdminCatalogueCheckRunSchema>;
export type AdminRegisterEvent = Static<typeof AdminRegisterEventSchema>;
export type AdminRegisterDetail = Static<typeof AdminRegisterDetailSchema>;
export type AdminRegisterResolveBody = Static<typeof AdminRegisterResolveBodySchema>;
export type AdminRegisterResolveResult = Static<typeof AdminRegisterResolveResultSchema>;
