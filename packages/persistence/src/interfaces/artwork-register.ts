import type {
  ArtworkRegisterEntry,
  FieldConflict,
  GallerySalePlan,
  MoveAgreementRecord,
  MoveRecord,
  NewArtworkRegisterEntry,
  OfferRef,
  OfferState,
  OfferTransitionRefusal,
  RegisterConflictField,
  RegisterField,
  ReopenGallerySaleRefusal,
  StockCodeKind,
  StockCodeSeries,
  ZohoChange,
  ZohoImageSource,
} from "@auction/artwork-register-contracts";

/** `zoho`, `system`, or `staff:<user id>`. */
export type RegisterActor = string;

export type RegisterEventType =
  | "created"
  | "offer_moved"
  | "zoho_change_applied"
  | "conflict_recorded"
  | "conflict_resolved"
  | "zoho_writeback_recorded"
  | "move_confirmed"
  | "lax_art_draft_created"
  | "zoho_link_linked"
  | "zoho_link_unlinked"
  | "sold_while_live_raised"
  | "sold_while_live_resolved"
  | "sold_while_live_overridden"
  | "gallery_sale_recorded"
  | "gallery_sale_reopened"
  | "location_moved"
  | "restricted_material_cleared"
  | "restricted_material_clearance_lapsed";

export type RegisterEvent = {
  id: string;
  registerId: string;
  type: RegisterEventType;
  actor: RegisterActor;
  payload: Record<string, unknown>;
  createdAt: Date;
};

export type RegisterConflict = {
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

export type ConflictCursor = { detectedAt: Date; id: string };

/** Reads that Bid, Shop and staff screens share. */
export interface IArtworkRegisterReader {
  findById(id: string): Promise<ArtworkRegisterEntry | null>;
  findByZohoProductId(zohoProductId: string): Promise<ArtworkRegisterEntry | null>;
  findByStockCode(stockCode: string): Promise<ArtworkRegisterEntry | null>;
  /**
   * The highest number issued for a kind, artist and collection in any year, or null. Prints
   * count both `LAX-PRT-` and the older `LAX-PRI-` codes.
   */
  highestStockNumber(series: StockCodeSeries): Promise<number | null>;
  listEvents(registerId: string, limit: number): Promise<RegisterEvent[]>;
  /** Open conflicts, oldest first. */
  listOpenConflicts(limit: number, after?: ConflictCursor): Promise<RegisterConflict[]>;
}

export type CreateRegisterEntryResult =
  | { ok: true; entry: ArtworkRegisterEntry }
  | {
      ok: false;
      reason: "duplicate_zoho_product" | "duplicate_stock_code" | "source_original_invalid";
    };

/** A new artwork whose stock code LAX chooses. */
export type IssueRegisterEntry = Omit<
  NewArtworkRegisterEntry,
  "stockCode" | "kind" | "sourceOriginalId"
> & {
  /** The collection code, 2 to 4 capital letters or digits. */
  collectionCode: string;
};

export type IssueRegisterEntryResult =
  | { ok: true; entry: ArtworkRegisterEntry }
  | {
      ok: false;
      reason:
        | "duplicate_zoho_product"
        | "invalid_code"
        | "original_not_found"
        | "numbers_exhausted"
        /** The mirrored print code already belongs to a print of a different original. */
        | "print_code_taken_by_other_original"
        /** This original already has its print group. */
        | "print_group_exists";
      message: string;
    };

export type ApplyZohoChangeResult =
  | { status: "not_found" }
  /** The entry already holds this change or a newer one. */
  | { status: "stale"; entry: ArtworkRegisterEntry }
  | {
      status: "applied";
      entry: ArtworkRegisterEntry;
      applied: RegisterField[];
      conflicts: FieldConflict[];
    };

export type ClearRestrictedMaterialInput = {
  registerId: string;
  /** The value staff saw and cleared; refused when Zoho's value is no longer this. */
  expected: string;
  reason: string;
  /** `staff:<user id>`. */
  actor: RegisterActor;
  now: Date;
};

export type ClearRestrictedMaterialResult =
  | { ok: true; entry: ArtworkRegisterEntry }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_a_bid_item"
        | "nothing_to_clear"
        | "value_changed"
        | "already_cleared";
    };

/** Zoho's `Restricted_Material` as read on a record LAX otherwise holds (nothing else applied). */
export type RestrictedMaterialFromZohoInput = {
  zohoProductId: string;
  /** Zoho's raw value (null when blank). */
  value: string | null;
  /** Zoho's `Modified_Time` for the read; an older read than the register holds changes nothing. */
  modifiedAt: Date;
};

export type RestrictedMaterialFromZohoResult =
  | { status: "not_found" | "not_a_bid_item" | "stale" | "unchanged" }
  | { status: "applied"; entry: ArtworkRegisterEntry; clearanceLapsed: boolean };

export type MoveOfferInput = {
  registerId: string;
  /** The version the caller read; the move is refused if the record has changed since. */
  expectedVersion: number;
  to: OfferState;
  ref: OfferRef | null;
  actor: RegisterActor;
  now: Date;
};

export type MoveOfferResult =
  | { ok: true; entry: ArtworkRegisterEntry }
  | { ok: false; reason: "not_found" | "version_conflict" | OfferTransitionRefusal };

export type ResolveConflictInput = {
  conflictId: string;
  resolution: "kept_lax" | "accepted_zoho";
  resolvedBy: RegisterActor;
  now: Date;
};

export type ResolveConflictResult =
  | { ok: true; conflict: RegisterConflict }
  | {
      ok: false;
      reason:
        | "not_found"
        | "already_resolved"
        /** Accepting Zoho's value is not offered for this field. */
        | "cannot_accept_field"
        /** Zoho's stock code is not a LAX stock code, or would turn an original into a print. */
        | "invalid_stock_code"
        /** Another artwork already holds Zoho's stock code. */
        | "stock_code_taken"
        /** LAX issued this stock code: only a legacy code from Zoho may be replaced (10.2). */
        | "code_issued_by_lax";
    };

export type RecordCatalogueStatusWrittenInput = {
  registerId: string;
  /** The Status LAX wrote to the Zoho Product. */
  status: string;
  now: Date;
};

export type RecordCatalogueStatusWrittenResult = {
  status: "not_found" | "unchanged" | "recorded";
};

export type CatalogueStatusLedger = {
  written: string | null;
  conflictOpen: boolean;
};

export type RecordCatalogueStatusConflictInput = {
  registerId: string;
  /** The Status the Zoho Product shows now. */
  zohoStatus: string;
  /** The Status LAX would have written. */
  laxStatus: string;
  /** When the Zoho Product was last modified, as read with the Status. */
  zohoModifiedAt: Date;
  /**
   * `zoho_automation` when the Status was set as Zoho's integration user (a workflow or blueprint
   * reacting to LAX's write), not by staff. Kept on the history event so it reads as such;
   * absent for a change by anyone else.
   */
  cause?: "zoho_automation";
  now: Date;
};

export type RecordCatalogueStatusConflictResult = {
  /** `unchanged` when an open conflict already holds both values. */
  status: "not_found" | "unchanged" | "recorded";
};

export type RecordStockCodeConflictInput = {
  registerId: string;
  /** The stock code the Zoho Product shows now. */
  zohoStockCode: string;
  /** The stock code LAX would have written. */
  laxStockCode: string;
  /** When the Zoho Product was last modified, as read with the stock code. */
  zohoModifiedAt: Date;
  now: Date;
};

export type RecordGallerySaleInput = { registerId: string; now: Date };

export type RecordGallerySaleResult =
  | { status: "not_found" }
  /** Nothing to record (already sold, not Sold in Zoho, or a lot or private sale holds it). */
  | { status: "unchanged"; entry: ArtworkRegisterEntry; plan: GallerySalePlan }
  | {
      status: "recorded";
      entry: ArtworkRegisterEntry;
      from: "held" | "withdrawn" | "lax_art";
      /** The lax.art listing the artwork was on, which has to come off sale. */
      laxArtListingId: string | null;
    };

export type ReopenGallerySaleInput = {
  registerId: string;
  reason: string;
  /** `staff:<user id>` of the Administrator. */
  actor: RegisterActor;
  /** The version the caller read, when it read one. */
  expectedVersion?: number;
  now: Date;
};

export type ReopenGallerySaleOutcome =
  | { ok: true; entry: ArtworkRegisterEntry; reason: string }
  | { ok: false; refusal: ReopenGallerySaleRefusal | "not_found" | "version_conflict" };

/**
 * Sales made in the gallery, which Zoho reports by setting the Product's Status to Sold. Zoho wins:
 * the register records them as sold with no person deciding. Only an Administrator takes one back.
 */
export interface IGallerySaleRegister {
  /**
   * Records a gallery sale when, under the row lock, Zoho's Sold still applies (`planGallerySale`).
   * Leaves a history entry and publishes `artwork_register.offer_changed`. Safe to repeat.
   */
  recordGallerySale(input: RecordGallerySaleInput): Promise<RecordGallerySaleResult>;
  /**
   * Undoes a gallery sale recorded by mistake: the artwork returns to held. Refused unless it is a
   * gallery sale and Zoho no longer says Sold. The reason is kept in the history.
   */
  reopenGallerySale(input: ReopenGallerySaleInput): Promise<ReopenGallerySaleOutcome>;
  /**
   * Originals Zoho shows as Sold that are held, withdrawn or on lax.art: sales not yet recorded,
   * for the nightly check. By id; pass the last id to read the next page.
   */
  listGallerySaleCandidates(limit: number, afterId?: string): Promise<string[]>;
}

/**
 * Writes to the register. Every write that changes a record is optimistic (the version moves
 * on) and leaves an event. Bid and Shop reach the register only through this port.
 */
export interface IArtworkRegisterRepository
  extends IArtworkRegisterReader,
    IRegisterOfferConflicts,
    IGallerySaleRegister {
  /** Adds a record, held and unlisted, and records that it was created. */
  create(
    entry: NewArtworkRegisterEntry,
    actor: RegisterActor,
    now: Date,
  ): Promise<CreateRegisterEntryResult>;
  /**
   * Adds a record under the next free stock code for its kind, artist and collection. The number
   * runs across years, so the registration year is only written into the code. Issuing is
   * serialised per kind, artist and collection, so concurrent calls never share a number.
   */
  issue(
    kind: StockCodeKind,
    entry: IssueRegisterEntry,
    actor: RegisterActor,
    now: Date,
  ): Promise<IssueRegisterEntryResult>;
  /**
   * Adds the print group of an original, with the original's artist, collection, year and number
   * (`LAX-ORI-MP-GAC-26-0037` becomes `LAX-PRT-MP-GAC-26-0037`). Never renumbers: a code already
   * held by a print of another original is refused.
   */
  issuePrintGroup(
    originalId: string,
    entry: Omit<IssueRegisterEntry, "collectionCode" | "artist">,
    actor: RegisterActor,
    now: Date,
  ): Promise<IssueRegisterEntryResult>;
  /**
   * Applies a change reported by Zoho: Zoho-owned fields are updated, LAX-owned fields that
   * differ become open conflicts and are never applied. Safe to call twice with the same change.
   */
  applyZohoChange(change: ZohoChange, now: Date): Promise<ApplyZohoChangeResult>;
  /**
   * An Administrator clears a Bid item's restricted material for the value Zoho shows now
   * (`expected`), with a reason. The clearance is dropped by `applyZohoChange` as soon as Zoho's
   * value changes, so the item is held again (question 9.7).
   */
  clearRestrictedMaterial(
    input: ClearRestrictedMaterialInput,
  ): Promise<ClearRestrictedMaterialResult>;
  /**
   * Keeps a Bid item's `Restricted_Material` in step with Zoho while the rest of the record is held
   * (an unknown `Maker_Code`, an `Item_Type` change, a typed stock code...): only that one field is
   * written, and a clearance for another value is dropped with a `restricted_material_clearance_lapsed`
   * history entry, so "Offer at auction" and the clearance screen never read a stale value.
   */
  applyRestrictedMaterialFromZoho(
    input: RestrictedMaterialFromZohoInput,
    now: Date,
  ): Promise<RestrictedMaterialFromZohoResult>;
  /** Moves the artwork to a new place under the one-place-at-a-time rules. */
  moveOffer(input: MoveOfferInput): Promise<MoveOfferResult>;
  /**
   * Notes that LAX wrote this Status to the Zoho Product, so the register's copy of Zoho's value
   * matches and the change coming back through the inbound sync is seen as no change. The value is
   * also kept apart as the Status LAX last wrote, and an open Status conflict for the record is
   * closed: LAX and Zoho agree again.
   */
  recordCatalogueStatusWritten(
    input: RecordCatalogueStatusWrittenInput,
  ): Promise<RecordCatalogueStatusWrittenResult>;
  /**
   * Closes an open Status conflict because Zoho now shows the Status LAX wants. Records nothing as
   * "written": LAX sent nothing, so `catalogue_status_written` is left as it is. The event says the
   * conflict closed because Zoho matched LAX, not because LAX wrote.
   */
  closeCatalogueStatusConflict(input: { registerId: string; now: Date }): Promise<{
    closed: boolean;
  }>;
  /**
   * For each record found: the Status LAX last wrote to the Zoho Product (null when it has not
   * written one) and whether a Status conflict is open. Records not found are absent.
   */
  findCatalogueStatusLedgers(
    registerIds: readonly string[],
  ): Promise<Map<string, CatalogueStatusLedger>>;
  /**
   * Raises a Status conflict: Zoho shows a value LAX did not write, so LAX left it alone. Raising
   * it again with the same values changes nothing; with other values it updates the open one.
   */
  recordCatalogueStatusConflict(
    input: RecordCatalogueStatusConflictInput,
  ): Promise<RecordCatalogueStatusConflictResult>;
  /**
   * Raises a stock code conflict: Zoho shows a stock code LAX did not write, so LAX left it alone.
   * The same conflict the inbound sync raises; raising it again with the same values changes
   * nothing, with other values it updates the open one.
   */
  recordStockCodeConflict(
    input: RecordStockCodeConflictInput,
  ): Promise<RecordCatalogueStatusConflictResult>;
  /**
   * Decides a conflict. Keeping LAX's value changes nothing in the register. Accepting Zoho's value
   * for a stock code applies it in the same transaction, after checking it is a valid code for
   * this artwork and that no other artwork holds it; otherwise the conflict stays open.
   */
  resolveConflict(input: ResolveConflictInput): Promise<ResolveConflictResult>;
  /**
   * True when LAX issued the record's stock code, so "Accept Zoho's" is not offered: only a legacy
   * code that came from Zoho before the switch may be replaced by Zoho's (design 10.2).
   */
  isStockCodeIssuedByLax(registerId: string): Promise<boolean>;
}

export type RecordMoveConfirmedInput = {
  registerId: string;
  /** `staff:<user id>` of the person who confirmed the move. */
  actor: RegisterActor;
  /** What was confirmed: the direction, the sale or lot, and the consignor's agreement. */
  record: MoveRecord;
  now: Date;
};

/**
 * Keeps the reason behind a move in the register's history, next to the offer moves themselves:
 * who confirmed it, where it went, and whether the consignor's agreement was confirmed. A move
 * that names a lot is recorded once per lot and direction, so a retry or a second click does not
 * add a second entry.
 */
export interface IArtworkMoveHistory {
  recordMoveConfirmed(
    input: RecordMoveConfirmedInput,
  ): Promise<{ status: "not_found" | "recorded" | "already_recorded" }>;
}

export type RecordLaxArtDraftCreatedInput = {
  registerId: string;
  /** `staff:<user id>` of the person who made the draft. */
  actor: RegisterActor;
  artworkId: string;
  now: Date;
  /** The consignor agreement the offer read (ZI-5), kept in the history entry. */
  consignorAgreement?: MoveAgreementRecord;
};

/** Keeps "a lax.art draft was made from this record" in the register's history. */
export interface IArtworkDraftHistory {
  recordLaxArtDraftCreated(input: RecordLaxArtDraftCreatedInput): Promise<void>;
}

export type ReplaceZohoImagesInput = {
  zohoProductId: string;
  /** Zoho's pictures in Zoho's order; the first is the cover. May be empty. */
  sources: readonly ZohoImageSource[];
  now: Date;
};

export type ReplaceZohoImagesResult =
  | { status: "not_found" }
  /** The pictures already matched; only the time they were checked moved. */
  | { status: "unchanged" }
  | { status: "replaced"; entry: ArtworkRegisterEntry };

export type ImageCheckCandidate = {
  zohoProductId: string;
  sources: ZohoImageSource[];
};

/**
 * The record of which Zoho picture each stored copy came from. Separate from the register's other
 * Zoho-owned fields because pictures change without Zoho changing the Product's modified time.
 */
export interface IArtworkImageStore {
  /** The pictures the register holds for a Product, or null when it has no record. */
  findImageSources(zohoProductId: string): Promise<ZohoImageSource[] | null>;
  /**
   * Replaces the pictures with Zoho's current ones and notes the check. A change bumps the record's
   * version and leaves a history entry; an unchanged list leaves both alone.
   */
  replaceZohoImages(input: ReplaceZohoImagesInput): Promise<ReplaceZohoImagesResult>;
  /** Records never checked, then those checked longest ago before `before`. */
  listImageCheckCandidates(before: Date, limit: number): Promise<ImageCheckCandidate[]>;
}

export type AuctionOfferSale = { id: string; title: string; startsAt: Date; endsAt: Date };

export type AuctionOfferDraftLotSummary = {
  lotId: string;
  saleId: string | null;
  saleTitle: string | null;
};

export type AuctionOfferDraftLot = {
  lotId: string;
  saleId: string | null;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
};

/** The catalogue facts of the lot holding an artwork's place, with how far lot and sale have gone. */
export type AuctionOfferLotCatalogue = {
  lotId: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  saleStatus: string | null;
  title: string;
  medium: string | null;
  dimensions: string | null;
  images: string[];
};

/** What LAX Bid shows another product that wants to offer an artwork at auction. */
export interface IAuctionOfferReader {
  /** Sales still being set up and not yet started, soonest first. */
  listSalesOpenForOffer(now: Date): Promise<AuctionOfferSale[]>;
  /** The lot that currently holds this artwork's place in Bid (draft, scheduled or live), if any. */
  findOpenLotForRegister(registerId: string): Promise<AuctionOfferDraftLot | null>;
  /** The artwork's draft lot, with its sale's title; null once the lot is scheduled or gone. */
  findDraftLotForRegister(registerId: string): Promise<AuctionOfferDraftLotSummary | null>;
  /** The catalogue facts of the lot that holds this artwork's place (draft, scheduled or live), if any. */
  findLotCatalogueForRegister(registerId: string): Promise<AuctionOfferLotCatalogue | null>;
}

export type LotRegisterLink = {
  registerId: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  hasWinner: boolean;
  /** ATG reports the lot sold. A lot sold there has no LAX winner, so this is its only sold fact. */
  soldOnAtg: boolean;
};

/**
 * Which register record a Bid lot offers, and where the lot stands. The lot stores the link in its
 * own table; this reads it so the offer lock never needs the lot's other columns.
 */
export interface ILotRegisterLinkReader {
  /** The lot's link to the register, or null when the lot has none (or does not exist). */
  findLink(lotId: string): Promise<LotRegisterLink | null>;
}

/** Whether a lot was sold on ATG (The Saleroom). */
export interface IAtgLotSoldReader {
  /** True when ATG's result for the lot says it sold. False for a lot with no ATG link. */
  soldOnAtg(lotId: string): Promise<boolean>;
}

export type RecordOfferConflictInput = {
  registerId: string;
  /** Why staff need to look, in words they can act on. */
  message: string;
  /** Where the register shows the artwork now. */
  state: OfferState;
  /** The lot the change was for. */
  lotId: string;
  now: Date;
};

/** Raises a staff item for an offer change the register could not make. */
export interface IRegisterOfferConflicts {
  /** Opens (or refreshes) the open offer-state conflict. True when a new one was opened. */
  recordOfferConflict(input: RecordOfferConflictInput): Promise<boolean>;
}

export type RecordZohoLinkInput = {
  registerId: string;
  /** `staff:<user id>` of the person who linked or unlinked. */
  actor: RegisterActor;
  artworkId: string;
  now: Date;
  /** What lax.art held before Zoho's values replaced it (linking), or why it was undone (unlinking). */
  detail: Record<string, unknown>;
};

/**
 * Keeps every link between a lax.art original and its register record in the record's history:
 * who linked or unlinked it, when, and why.
 */
export interface IArtworkLinkHistory {
  recordZohoLinked(input: RecordZohoLinkInput): Promise<void>;
  recordZohoUnlinked(input: RecordZohoLinkInput): Promise<void>;
}
