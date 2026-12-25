import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";
import { PRINT_PARTY_NAME_MAX_LENGTH } from "./admin-print-parties.js";

/**
 * Staff contracts for edition runs: the run an artwork sells (LAX standard, custom limited, open,
 * proof or companion), the facts staff confirm about it, open edition stock and linked listings.
 * The shapes match the shop domain's `EditionRunSpec` and `EditionFacts`, so LAX Admin can build
 * the "Shoppers will see" preview from the same describer the storefront uses.
 */

/** A custom limited run holds 2 to 500 prints. */
export const EDITION_RUN_MIN_SIZE = 2;
export const EDITION_RUN_MAX_SIZE = 500;
/** The most prints one stock batch adds to an open edition. */
export const STOCK_BATCH_MAX = 500;
export const STOCK_LOCATION_MAX_LENGTH = 200;
export const FACTS_REASON_MAX_LENGTH = 500;
export const CERTIFICATE_WEEKS_MAX = 52;

const Count = (maximum = EDITION_RUN_MAX_SIZE) => Type.Integer({ minimum: 0, maximum });

/** Wide bounds: the run rules (and their wording) are checked by the shop domain, not here. */
const AllocationCount = () => Type.Integer({ minimum: 0, maximum: 100_000 });

export const AdminRunAllocationSchema = Type.Object(
  { buyer: AllocationCount(), artist: AllocationCount(), lax: AllocationCount() },
  { additionalProperties: false },
);

export const AdminProofsKeptSchema = Type.Object(
  { ap: Count(), pp: Count(), hc: Count(), bat: Count() },
  { additionalProperties: false },
);
export type AdminProofsKept = Static<typeof AdminProofsKeptSchema>;

export const AdminProofTypeSchema = Type.Union([
  Type.Literal("ap"),
  Type.Literal("pp"),
  Type.Literal("hc"),
]);
export type AdminProofType = Static<typeof AdminProofTypeSchema>;

/** What staff choose for a main run. Whether buyer prints are allowed follows the linked original. */
type MainRunInput =
  | { type: "lax_standard" }
  | {
      type: "custom_limited";
      size: number;
      allocation: { buyer: number; artist: number; lax: number };
    }
  | {
      type: "open";
      /**
       * How each batch of new stock divides: a ratio of whole numbers for the buyer of the
       * original (the collector), the artist and LAX. 10 / 10 / 4 by default.
       */
      ratio: { buyer: number; artist: number; lax: number };
    }
  | {
      /**
       * The open run as LAX Admin sent it before the collector share: the artist's percent, LAX
       * the rest. Still accepted, and read as the ratio 0 / percent / 100 − percent.
       */
      type: "open";
      defaultArtistPct: number;
    };

/**
 * One object with every field optional, typed as the union above. shop-api validates with
 * `removeAdditional: "all"`, which strips a union member's fields while an earlier member is
 * tried, so a union here would reach the API as `{ type }` alone. The API checks that the fields
 * the type needs are present (edition-run-input.ts).
 */
export const AdminMainRunInputSchema = Type.Unsafe<MainRunInput>(
  Type.Object(
    {
      type: Type.Union([
        Type.Literal("lax_standard"),
        Type.Literal("custom_limited"),
        Type.Literal("open"),
      ]),
      size: Type.Optional(Type.Integer({ minimum: 0, maximum: 100_000 })),
      allocation: Type.Optional(AdminRunAllocationSchema),
      ratio: Type.Optional(AdminRunAllocationSchema),
      defaultArtistPct: Type.Optional(Type.Integer({ minimum: 0, maximum: 100 })),
    },
    { additionalProperties: false },
  ),
);
export type AdminMainRunInput = Static<typeof AdminMainRunInputSchema>;

export const AdminStockCustodySchema = Type.Union([
  Type.Literal("unprinted"),
  Type.Literal("stored"),
]);

/**
 * One addition of prints to an open edition: how many, and whether they are printed yet. The run's
 * ratio apportions them cumulatively (who holds each print is never chosen by hand).
 */
export const AdminStockBatchInputSchema = Type.Object(
  {
    quantity: Type.Optional(Type.Integer({ minimum: 1, maximum: STOCK_BATCH_MAX })),
    /**
     * Sent by LAX Admin before the cumulative apportionment, instead of `quantity`. Still
     * accepted during the deploy: their total is the batch's quantity, apportioned by the ratio.
     */
    buyerCount: Type.Optional(Count(STOCK_BATCH_MAX)),
    artistCount: Type.Optional(Count(STOCK_BATCH_MAX)),
    laxCount: Type.Optional(Count(STOCK_BATCH_MAX)),
    custody: AdminStockCustodySchema,
    storageLocation: Type.Optional(
      Type.Union([Type.String({ maxLength: STOCK_LOCATION_MAX_LENGTH }), Type.Null()]),
    ),
  },
  { additionalProperties: false },
);
export type AdminStockBatchInput = Static<typeof AdminStockBatchInputSchema>;

const SignatureMediumSchema = Type.Union([Type.Literal("pencil"), Type.Literal("ink")]);
const SignaturePlaceSchema = Type.Union([Type.Literal("front_lower_margin"), Type.Literal("back")]);

export const AdminSignatureSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal("hand_signed"),
      medium: SignatureMediumSchema,
      place: SignaturePlaceSchema,
    },
    { additionalProperties: false },
  ),
  Type.Object({ kind: Type.Literal("plate_signed") }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal("estate_stamped") }, { additionalProperties: false }),
  Type.Object(
    { kind: Type.Literal("estate_signed"), place: SignaturePlaceSchema },
    { additionalProperties: false },
  ),
  Type.Object({ kind: Type.Literal("unsigned") }, { additionalProperties: false }),
]);

/** The written authority a London Art Exchange certificate stands on. Staff only. */
export const AdminCertificateAuthoritySchema = Type.Object(
  {
    givenBy: Type.Union([Type.Literal("artist"), Type.Literal("estate")]),
    /** The date of the letter, as YYYY-MM-DD. */
    datedOn: Type.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
    /** Where the signed letter is kept. */
    reference: Type.String({ minLength: 1, maxLength: 200 }),
  },
  { additionalProperties: false },
);

export const AdminCertificateSchema = Type.Union([
  Type.Object({ kind: Type.Literal("none") }, { additionalProperties: false }),
  Type.Object(
    {
      kind: Type.Literal("included"),
      issuer: Type.Union([Type.Literal("artist"), Type.Literal("publisher"), Type.Literal("lax")]),
      form: Type.Union([Type.Literal("paper"), Type.Literal("digital"), Type.Literal("both")]),
      arrives: Type.Union([
        Type.Object({ kind: Type.Literal("with_print") }, { additionalProperties: false }),
        Type.Object(
          {
            kind: Type.Literal("separately"),
            withinWeeks: Type.Integer({ minimum: 1, maximum: CERTIFICATE_WEEKS_MAX }),
          },
          { additionalProperties: false },
        ),
      ]),
      numberedToMatch: Type.Boolean(),
      numberedToMatchReason: Type.Optional(Type.String({ maxLength: FACTS_REASON_MAX_LENGTH })),
      /** Required when London Art Exchange issues the certificate, and only then. */
      authority: Type.Optional(AdminCertificateAuthoritySchema),
    },
    { additionalProperties: false },
  ),
]);

/** A blind stamp on the print. "none" and an absent value both say nothing. */
export const AdminStampSchema = Type.Union([
  Type.Literal("none"),
  Type.Literal("publisher_blind"),
  Type.Literal("printer_blind"),
  Type.Literal("estate_back"),
]);

/** The publisher: the artist, London Art Exchange, or a name from the Settings list. */
export const AdminPublisherSchema = Type.Union([
  Type.Object({ kind: Type.Literal("artist") }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal("lax") }, { additionalProperties: false }),
  Type.Object(
    {
      kind: Type.Literal("named"),
      name: Type.String({ minLength: 1, maxLength: PRINT_PARTY_NAME_MAX_LENGTH }),
    },
    { additionalProperties: false },
  ),
]);

/** What is true of every print in the run. Nothing here is free text that reaches a storefront. */
export const AdminEditionFactsSchema = Type.Object(
  {
    numbering: Type.Union([
      Type.Literal("on_print"),
      Type.Literal("on_certificate"),
      Type.Literal("none"),
    ]),
    signature: AdminSignatureSchema,
    certificate: AdminCertificateSchema,
    stamp: Type.Optional(AdminStampSchema),
    /** A name from the printers and publishers list; absent says nothing. */
    printedBy: Type.Optional(
      Type.Union([
        Type.String({ minLength: 1, maxLength: PRINT_PARTY_NAME_MAX_LENGTH }),
        Type.Null(),
      ]),
    ),
    publishedBy: Type.Optional(Type.Union([AdminPublisherSchema, Type.Null()])),
  },
  { additionalProperties: false },
);
export type AdminEditionFacts = Static<typeof AdminEditionFactsSchema>;

/** The run chosen when an artwork is created, with what is known of it so far. */
export const AdminNewRunInputSchema = Type.Object(
  {
    spec: AdminMainRunInputSchema,
    proofsKept: Type.Optional(AdminProofsKeptSchema),
    /** Left out while staff have not recorded the facts; publishing waits for them. */
    facts: Type.Optional(AdminEditionFactsSchema),
    /** "I have checked these facts against the print or the publisher's records". */
    factsConfirmed: Type.Optional(Type.Boolean()),
    /** Open editions only: the prints to start with. */
    firstBatch: Type.Optional(AdminStockBatchInputSchema),
  },
  { additionalProperties: false },
);
export type AdminNewRunInput = Static<typeof AdminNewRunInputSchema>;

/** Changes the run of a draft whose prints have not been offered for sale. */
export const AdminRunUpdateBodySchema = Type.Object(
  {
    spec: AdminMainRunInputSchema,
    proofsKept: AdminProofsKeptSchema,
    /** The artwork's version when the editor opened it. */
    expectedVersion: Type.String({ format: "date-time", maxLength: 40 }),
  },
  { additionalProperties: false },
);
export type AdminRunUpdateBody = Static<typeof AdminRunUpdateBodySchema>;

/** The facts row's own version: null when no facts have been saved for the run yet. */
const FactsVersionSchema = Type.Union([
  Type.String({ format: "date-time", maxLength: 40 }),
  Type.Null(),
]);

export const AdminEditionFactsSaveBodySchema = Type.Object(
  {
    facts: AdminEditionFactsSchema,
    confirmed: Type.Boolean(),
    expectedFactsVersion: FactsVersionSchema,
  },
  { additionalProperties: false },
);
export type AdminEditionFactsSaveBody = Static<typeof AdminEditionFactsSaveBodySchema>;

/** Shop admins only, after a sale: the new facts and why. Orders already paid keep their record. */
export const AdminEditionFactsCorrectBodySchema = Type.Object(
  {
    facts: AdminEditionFactsSchema,
    reason: Type.String({ minLength: 1, maxLength: FACTS_REASON_MAX_LENGTH }),
    expectedFactsVersion: FactsVersionSchema,
  },
  { additionalProperties: false },
);
export type AdminEditionFactsCorrectBody = Static<typeof AdminEditionFactsCorrectBodySchema>;

export const AdminEditionFactsSaveResponseSchema = Type.Object({
  factsVersion: Type.String(),
  confirmed: Type.Boolean(),
});

export const ADMIN_EDITION_FACTS_BULK_MAX = 100;

/** The same facts for several runs at once. Runs with paid orders are left as they are. */
export const AdminEditionFactsBulkBodySchema = Type.Object(
  {
    artworkIds: Type.Array(Type.String({ format: "uuid" }), {
      minItems: 1,
      maxItems: ADMIN_EDITION_FACTS_BULK_MAX,
      uniqueItems: true,
    }),
    facts: AdminEditionFactsSchema,
    confirmed: Type.Boolean(),
  },
  { additionalProperties: false },
);
export type AdminEditionFactsBulkBody = Static<typeof AdminEditionFactsBulkBodySchema>;

export const AdminEditionFactsBulkResponseSchema = Type.Object({
  results: Type.Array(
    Type.Object({
      artworkId: Type.String({ format: "uuid" }),
      outcome: Type.Union([
        Type.Literal("changed"),
        Type.Literal("skipped"),
        Type.Literal("refused"),
        Type.Literal("not_found"),
      ]),
      message: Type.Optional(Type.String()),
    }),
  ),
});
export type AdminEditionFactsBulkResponse = Static<typeof AdminEditionFactsBulkResponseSchema>;

export const AdminStockBatchBodySchema = AdminStockBatchInputSchema;
export type AdminStockBatchBody = AdminStockBatchInput;

export const AdminStockBatchResponseSchema = Type.Object({
  batchId: Type.String({ format: "uuid" }),
  firstStockRef: Type.Integer(),
  quantity: Type.Integer(),
  /** Prints the buyer of the original owns. */
  buyerCount: Type.Integer({ minimum: 0 }),
  artistCount: Type.Integer({ minimum: 0 }),
  /** Every print LAX owns, including those held for the collector. */
  laxCount: Type.Integer({ minimum: 0 }),
  /** The collector's part LAX holds because the original had not sold. */
  heldForBuyerCount: Type.Integer({ minimum: 0 }),
  /** LAX's prints go on sale when they are added; the artist offers theirs. */
  laxPrintsOnSale: Type.Integer({ minimum: 0 }),
});

export const AdminProofListingBodySchema = Type.Object(
  {
    proofType: AdminProofTypeSchema,
    count: Type.Integer({ minimum: 1, maximum: EDITION_RUN_MAX_SIZE }),
    owner: Type.Union([Type.Literal("artist"), Type.Literal("lax")]),
    printPricePence: Type.Optional(Type.Integer({ minimum: 1, maximum: 10_000_000 })),
    /** Hors commerce only: the shop admin's approval to sell proofs not made for sale. */
    horsCommerceApproved: Type.Optional(Type.Boolean()),
  },
  { additionalProperties: false },
);
export type AdminProofListingBody = Static<typeof AdminProofListingBodySchema>;

/** Another run of the same image: its own run and facts, the rest copied from the main run. */
export const AdminCompanionListingBodySchema = Type.Object(
  {
    slug: Type.String({ minLength: 1, maxLength: 120, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" }),
    title: Type.String({ minLength: 1, maxLength: 200 }),
    run: AdminNewRunInputSchema,
    printPricePence: Type.Optional(Type.Integer({ minimum: 1, maximum: 10_000_000 })),
  },
  { additionalProperties: false },
);
export type AdminCompanionListingBody = Static<typeof AdminCompanionListingBodySchema>;

/**
 * Prints made from an original: a Shop draft linked to it, with its own title and run. The
 * artist, images, medium and dimensions are copied from the original.
 */
export const AdminOriginalPrintsSchema = Type.Object(
  {
    title: Type.String({ minLength: 1, maxLength: 200 }),
    run: AdminNewRunInputSchema,
  },
  { additionalProperties: false },
);
export type AdminOriginalPrints = Static<typeof AdminOriginalPrintsSchema>;

export const AdminPrintsFromOriginalResponseSchema = Type.Object({
  artworkId: Type.String({ format: "uuid" }),
  slug: Type.String(),
  version: Type.String(),
  /** How many prints the run created. */
  editionCount: Type.Integer({ minimum: 0 }),
});
export type AdminPrintsFromOriginalResponse = Static<typeof AdminPrintsFromOriginalResponseSchema>;

/** What differs about one print, from the fixed choices; at least one is needed. */
export const AdminPrintExceptionSchema = Type.Object(
  {
    remarque: Type.Optional(
      Type.Object(
        {
          medium: Type.Union([
            Type.Literal("pencil"),
            Type.Literal("ink"),
            Type.Literal("coloured_pencil"),
          ]),
          place: Type.Union([
            Type.Literal("lower_margin"),
            Type.Literal("upper_margin"),
            Type.Literal("side_margin"),
          ]),
        },
        { additionalProperties: false },
      ),
    ),
    dedicated: Type.Optional(Type.Literal(true)),
    signature: Type.Optional(AdminSignatureSchema),
    condition: Type.Optional(
      Type.Union([
        Type.Literal("light_handling_marks"),
        Type.Literal("margin_toning"),
        Type.Literal("small_crease_in_margin"),
      ]),
    ),
  },
  { additionalProperties: false },
);
export type AdminPrintException = Static<typeof AdminPrintExceptionSchema>;

/** Sell one print of a numbered run or proof listing on its own, at its own price. */
export const AdminSetPrintApartBodySchema = Type.Object(
  {
    differences: AdminPrintExceptionSchema,
    printPricePence: Type.Integer({ minimum: 1, maximum: 10_000_000 }),
  },
  { additionalProperties: false },
);
export type AdminSetPrintApartBody = Static<typeof AdminSetPrintApartBodySchema>;

export const AdminReturnPrintResponseSchema = Type.Object({
  /** The run the print went back to. */
  artworkId: Type.String({ format: "uuid" }),
  version: Type.String(),
});
export type AdminReturnPrintResponse = Static<typeof AdminReturnPrintResponseSchema>;

/** Why a print cannot be set apart (or returned) right now. */
export const AdminPrintBlockSchema = Type.Object({
  kind: Type.Union([
    Type.Literal("sold"),
    Type.Literal("in_basket"),
    Type.Literal("held"),
    Type.Literal("withdrawn"),
    Type.Literal("not_for_sale"),
    Type.Literal("already_apart"),
  ]),
  /** When a basket's reservation ends. */
  until: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
});
export type AdminPrintBlock = Static<typeof AdminPrintBlockSchema>;

/** One print of a numbered run or proof listing, for the Prints table. */
export const AdminRunPrintSchema = Type.Object({
  editionId: Type.String({ format: "uuid" }),
  /** The number as it reads on the print: "3" or "AP 1". */
  label: Type.String(),
  owner: Type.Union([Type.Literal("artist"), Type.Literal("lax"), Type.Literal("buyer")]),
  status: Type.Union([
    Type.Literal("not_on_sale"),
    Type.Literal("on_sale"),
    Type.Literal("in_basket"),
    Type.Literal("held"),
    Type.Literal("sold"),
    Type.Literal("withdrawn"),
    Type.Literal("set_apart"),
  ]),
  /** Why it cannot be set apart now; null when it can. */
  block: Type.Union([AdminPrintBlockSchema, Type.Null()]),
  /** The listing a print set apart is sold from. */
  setApart: Type.Union([
    Type.Object({
      listingArtworkId: Type.String({ format: "uuid" }),
      title: Type.String(),
      differences: Type.Array(Type.String()),
    }),
    Type.Null(),
  ]),
});
export type AdminRunPrint = Static<typeof AdminRunPrintSchema>;

/** For the listing of a print set apart: where it came from and whether it can go back. */
export const AdminSetApartInfoSchema = Type.Object({
  runArtworkId: Type.String({ format: "uuid" }),
  runTitle: Type.String(),
  /** "3" or "AP 1". */
  label: Type.String(),
  /** "No. 3 of 30" or "AP 1/3". */
  printOf: Type.String(),
  differences: Type.Array(Type.String()),
  /** Why it cannot go back to the run now (sold, in a basket); null when it can. */
  returnBlock: Type.Union([AdminPrintBlockSchema, Type.Null()]),
});
export type AdminSetApartInfo = Static<typeof AdminSetApartInfoSchema>;

export const AdminLinkedListingResponseSchema = Type.Object({
  artworkId: Type.String({ format: "uuid" }),
  slug: Type.String(),
  version: Type.String(),
});

/** The run as stored, in the shop domain's shape. */
const MainSpecSchema = Type.Union([
  Type.Object({ type: Type.Literal("lax_standard") }),
  Type.Object({
    type: Type.Literal("custom_limited"),
    size: Type.Integer(),
    allocation: Type.Object({
      buyer: Type.Integer(),
      artist: Type.Integer(),
      lax: Type.Integer(),
    }),
    linkedToOriginal: Type.Boolean(),
  }),
  Type.Object({
    type: Type.Literal("open"),
    ratio: Type.Object({
      buyer: Type.Integer(),
      artist: Type.Integer(),
      lax: Type.Integer(),
    }),
  }),
]);

export const AdminEditionRunSpecSchema = Type.Union([
  ...MainSpecSchema.anyOf,
  Type.Object({
    type: Type.Literal("proof"),
    proofType: AdminProofTypeSchema,
    size: Type.Integer(),
    owner: Type.Union([Type.Literal("artist"), Type.Literal("lax")]),
    mainRunId: Type.String({ format: "uuid" }),
    proofsKeptOnMain: Type.Integer(),
  }),
  Type.Object({
    type: Type.Literal("companion"),
    mainRunId: Type.String({ format: "uuid" }),
    run: MainSpecSchema,
  }),
  Type.Object({
    type: Type.Literal("set_apart"),
    mainRunId: Type.String({ format: "uuid" }),
    owner: Type.Union([Type.Literal("artist"), Type.Literal("lax")]),
  }),
]);
export type AdminEditionRunSpec = Static<typeof AdminEditionRunSpecSchema>;

const LinkedRunSchema = Type.Object({
  artworkId: Type.String({ format: "uuid" }),
  title: Type.String(),
  spec: AdminEditionRunSpecSchema,
});

export const AdminStockBatchSchema = Type.Object({
  batchId: Type.String({ format: "uuid" }),
  createdAt: Type.String({ format: "date-time" }),
  firstStockRef: Type.Integer(),
  quantity: Type.Integer(),
  buyerCount: Type.Integer(),
  artistCount: Type.Integer(),
  /** Every print LAX owns, including those held for the collector. */
  laxCount: Type.Integer(),
  /** Of LAX's prints, those made from the collector's part while the original had not sold. */
  heldForBuyerCount: Type.Integer(),
  custody: AdminStockCustodySchema,
  storageLocation: Type.Union([Type.String(), Type.Null()]),
  addedByName: Type.Union([Type.String(), Type.Null()]),
});
export type AdminStockBatch = Static<typeof AdminStockBatchSchema>;

export const AdminOpenStockSchema = Type.Object({
  onSale: Type.Integer({ minimum: 0 }),
  reserved: Type.Integer({ minimum: 0 }),
  sold: Type.Integer({ minimum: 0 }),
  toPrint: Type.Integer({ minimum: 0 }),
  inStorage: Type.Integer({ minimum: 0 }),
  /** The stock reference the next batch starts at. */
  nextStockRef: Type.Integer({ minimum: 1 }),
  /**
   * The linked original has sold, so new batches give the collector their part. Until then LAX
   * holds it for them.
   */
  collectorKnown: Type.Boolean(),
  /** Prints held for the collector now (LAX's until the original sells), sold or not. */
  heldForCollector: Type.Integer({ minimum: 0 }),
  /** Held prints that went to the collector when the original sold. */
  transferredToCollector: Type.Integer({ minimum: 0 }),
  /**
   * Prints given to each holder in the current ratio period (the collector's include those LAX
   * holds for them). The next batch is apportioned from these, so LAX Admin can show it first.
   */
  periodTotals: AdminRunAllocationSchema,
  batches: Type.Array(AdminStockBatchSchema),
});
export type AdminOpenStock = Static<typeof AdminOpenStockSchema>;

/** An order already paid for a print of this run, listed when its facts are corrected. */
export const AdminAffectedOrderSchema = Type.Object({
  orderId: Type.String({ format: "uuid" }),
  reference: Type.String(),
  paidAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
});

export const AdminEditionRunDetailSchema = Type.Object({
  spec: AdminEditionRunSpecSchema,
  proofsKept: AdminProofsKeptSchema,
  locks: Type.Object({
    /** A print has been offered for sale: size and allocation are fixed. */
    sizeAndAllocationLocked: Type.Boolean(),
    /** A print has sold: the facts are fixed, except through "Correct edition facts". */
    factsLocked: Type.Boolean(),
  }),
  facts: Type.Union([AdminEditionFactsSchema, Type.Null()]),
  factsConfirmed: Type.Union([
    Type.Object({
      byName: Type.Union([Type.String(), Type.Null()]),
      at: Type.String({ format: "date-time" }),
    }),
    Type.Null(),
  ]),
  factsVersion: FactsVersionSchema,
  /** Orders paid so far; the first 50 are listed. */
  paidOrderCount: Type.Integer({ minimum: 0 }),
  affectedOrders: Type.Array(AdminAffectedOrderSchema),
  /** For a proof or companion listing: the run it belongs to. */
  mainRun: Type.Union([LinkedRunSchema, Type.Null()]),
  /** For a main run: its proof and companion listings. */
  linkedListings: Type.Array(LinkedRunSchema),
  /** Open editions only. */
  stock: Type.Union([AdminOpenStockSchema, Type.Null()]),
  /** Numbered runs and proof listings: each print, for the Prints table. Null for the rest. */
  prints: Type.Union([Type.Array(AdminRunPrintSchema), Type.Null()]),
  /** A listing of a print set apart: where it came from. Null for every other listing. */
  setApart: Type.Union([AdminSetApartInfoSchema, Type.Null()]),
  /** The artist's written authority for certificates LAX issues, once recorded. */
  certificateAuthority: Type.Union([
    Type.Object({
      reference: Type.String(),
      recordedAt: Type.String({ format: "date-time" }),
    }),
    Type.Null(),
  ]),
  /** Hors commerce proof listings only: whether a shop admin has approved selling them. */
  horsCommerce: Type.Union([
    Type.Object({ approvedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]) }),
    Type.Null(),
  ]),
});
export type AdminEditionRunDetail = Static<typeof AdminEditionRunDetailSchema>;

/** For the artwork list: enough to label the run and to filter for facts that need review. */
export const AdminArtworkRunSummarySchema = Type.Object({
  spec: AdminEditionRunSpecSchema,
  factsStatus: Type.Union([Type.Literal("confirmed"), Type.Literal("needs_review")]),
  /** Paid orders exist, so the facts can only be corrected by a shop admin. */
  factsLocked: Type.Boolean(),
});
export type AdminArtworkRunSummary = Static<typeof AdminArtworkRunSummarySchema>;
