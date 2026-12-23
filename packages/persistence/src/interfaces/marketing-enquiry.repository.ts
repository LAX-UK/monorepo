import type { Database } from "@auction/db";
import type {
  EnquiryBudgetBand,
  EnquiryCloseReason,
  EnquiryContactPreference,
  EnquiryIntent,
  EnquiryRoutingRule,
  EnquiryStatus,
  EnquiryTiming,
  EnquiryView,
  LotEnquiryLiveState,
  LotEnquirySnapshot,
} from "@auction/domain";
import type { UploadOwner } from "./upload-persistence.repository.js";

export type MarketingEnquiryStatus = EnquiryStatus;

/** An enquiry as staff read it. */
export type MarketingEnquiryRecord = {
  id: string;
  /** What the sender quotes: E-1001 upwards. */
  reference: string;
  intent: EnquiryIntent;
  topic: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  sourcePage: string | null;
  status: MarketingEnquiryStatus;
  closeReason: EnquiryCloseReason | null;
  departmentSlug: string | null;
  assignedToUserId: string | null;
  userId: string | null;
  legalEntityId: string | null;
  marketingOptIn: boolean;
  version: number;
  createdAt: Date;
  /** When the enquiry was closed. */
  handledAt: Date | null;
  handledByUserId: string | null;
  /** When the client emailed a reply nobody has answered yet; null when nothing is waiting. */
  awaitingReplySince: Date | null;
};

/** The answers a private sale enquiry carries beyond the generic enquiry. */
export type PrivateSaleEnquiryDetail = {
  artist: string | null;
  title: string | null;
  medium: string | null;
  size: string | null;
  locationTown: string | null;
  locationCountry: string | null;
  priceInMindMinor: number | null;
  lookingFor: string | null;
  budgetBand: EnquiryBudgetBand | null;
  timing: EnquiryTiming | null;
  contactPreference: EnquiryContactPreference;
};

/** The lot a lot enquiry is about: the live link, and the lot as it was when the enquiry was sent. */
export type MarketingEnquiryLotRecord = LotEnquirySnapshot & {
  /** Null once the lot has been deleted; the snapshot stays. */
  lotId: string | null;
  /** The lot as it is now; null when the lot is deleted (or its link was cleared). */
  live: LotEnquiryLiveState | null;
};

/** A list row: the enquiry, and for a lot enquiry the lot it names as it was sent. */
export type MarketingEnquiryListRecord = MarketingEnquiryRecord & {
  lot: Pick<LotEnquirySnapshot, "lotNumber" | "title"> | null;
};

export type EnquiryAttachmentRecord = {
  id: string;
  uploadObjectId: string;
  kind: "image" | "document";
  position: number;
};

export type MarketingEnquiryDetailRecord = MarketingEnquiryRecord & {
  privateSale: PrivateSaleEnquiryDetail | null;
  /** Set for a lot enquiry (intent `lot`). */
  lot: MarketingEnquiryLotRecord | null;
  attachments: EnquiryAttachmentRecord[];
};

export type NewMarketingEnquiry = {
  intent: EnquiryIntent;
  topic: string;
  name: string;
  email: string;
  phone?: string | undefined;
  message: string;
  sourcePage?: string | undefined;
  departmentSlug?: string | undefined;
  assignedToUserId?: string | undefined;
  userId?: string | undefined;
  legalEntityId?: string | undefined;
  marketingOptIn: boolean;
  privateSale?: PrivateSaleEnquiryDetail | undefined;
  /** Written with the enquiry, in the same transaction; only for intent `lot`. */
  lot?: (LotEnquirySnapshot & { lotId: string }) | undefined;
};

/** The columns of one change to an enquiry; the version it is made against is separate. */
export type MarketingEnquiryChange = {
  status?: EnquiryStatus;
  closeReason?: EnquiryCloseReason | null;
  assignedToUserId?: string | null;
  /** Set with a close; cleared when a closed enquiry is reopened. */
  closed?: { at: Date; byUserId: string } | null;
  /** The change answers the client, so the thread no longer waits for a reply. */
  clearsAwaitingReply?: boolean;
};

/** What the viewer may see, resolved from their capabilities. */
export type EnquiryListScope = {
  viewerUserId: string;
  readsGeneral: boolean;
  readsPrivateSale: boolean;
};

export type EnquiryListFilter = {
  view: EnquiryView;
  scope: EnquiryListScope;
  intent?: EnquiryIntent | undefined;
  departmentSlug?: string | undefined;
  status?: EnquiryStatus | undefined;
  /** A user id, or `unassigned`. */
  assignee?: string | undefined;
  /** Text to find in the name, email, reference, or the artist or title of a private sale work. */
  search?: string | undefined;
  /** Overrides the view's order. */
  sort?: "oldest" | "newest" | undefined;
  /** Continue after this enquiry, in the view's order. */
  afterId?: string | null | undefined;
  limit: number;
};

/** How many enquiries sit in each status, for the list's view and filters apart from the status. */
export type EnquiryStatusCounts = Record<EnquiryStatus, number>;

/** A stored attachment file, as far as serving it needs. */
export type EnquiryAttachmentFile = { key: string; contentType: string };

/** The files an enquiry arrived with, as the sender left them. */
export type ClaimedEnquiryFiles = { images: number; documents: number };

/** Moves a sender's uploaded files onto the enquiry they were sent with. */
export interface IEnquiryAttachmentRepository {
  /**
   * Attaches the listed uploads to the enquiry inside the caller's transaction. Only files the
   * owner uploaded for an enquiry and that passed their checks are attached, in the order given,
   * up to the limit for each kind; any other id is left out without an error.
   */
  claimInTransaction(
    tx: Database,
    input: { enquiryId: string; owner: UploadOwner; uploadIds: readonly string[] },
  ): Promise<ClaimedEnquiryFiles>;
}

/** Enquiries from the contact form and the private sale enquiry page. */
export interface IMarketingEnquiryRepository {
  /** Stores an enquiry (and its private sale detail or lot snapshot) inside the caller's transaction. */
  createInTransaction(tx: Database, input: NewMarketingEnquiry): Promise<MarketingEnquiryRecord>;
  findById(id: string): Promise<MarketingEnquiryRecord | null>;
  /**
   * Reads the enquiry again inside the transaction and locks its row (FOR UPDATE) until the
   * transaction ends. Erasure and an emailed reply lock the same row first, so the caller sees
   * every change that has committed and nothing changes it until the caller is done.
   */
  lockByIdInTransaction(tx: Database, id: string): Promise<MarketingEnquiryRecord | null>;
  /** An enquiry by its reference (E-1042) or its id. */
  findByRef(ref: string): Promise<MarketingEnquiryDetailRecord | null>;
  /** One page of the list, limited to what the scope may see. Returns up to `limit + 1` rows. */
  list(filter: EnquiryListFilter): Promise<MarketingEnquiryListRecord[]>;
  /** Per-status counts for the same view, scope and filters, leaving the status filter and cursor out. */
  countByStatus(filter: EnquiryListFilter): Promise<EnquiryStatusCounts>;
  /** The stored file behind one attachment of an enquiry, or null when it is not that enquiry's. */
  findAttachmentFile(
    enquiryId: string,
    attachmentId: string,
  ): Promise<EnquiryAttachmentFile | null>;
  /**
   * Applies a change if the enquiry is still at `expectedVersion`, and bumps the version. Returns
   * the updated enquiry, or `null` when the version moved on (or the enquiry is gone).
   */
  updateInTransaction(
    tx: Database,
    id: string,
    expectedVersion: number,
    change: MarketingEnquiryChange,
  ): Promise<MarketingEnquiryRecord | null>;
  /**
   * Closes an open enquiry inside the caller's transaction. Returns the updated enquiry, or `null`
   * when it is not open (already closed or converted, or no such enquiry).
   */
  markHandledInTransaction(
    tx: Database,
    id: string,
    handledByUserId: string,
    at: Date,
  ): Promise<MarketingEnquiryRecord | null>;
}

export type EnquiryNoteRecord = {
  id: string;
  enquiryId: string;
  authorUserId: string | null;
  body: string;
  createdAt: Date;
};

/** Internal notes on an enquiry. */
export interface IEnquiryNoteRepository {
  addInTransaction(
    tx: Database,
    input: { enquiryId: string; authorUserId: string; body: string },
  ): Promise<EnquiryNoteRecord>;
  listForEnquiry(enquiryId: string): Promise<EnquiryNoteRecord[]>;
}

/** Department to specialist routing. */
export interface IEnquiryRoutingRepository {
  listRules(): Promise<EnquiryRoutingRule[]>;
  listRulesInTransaction(tx: Database): Promise<EnquiryRoutingRule[]>;
  /** Replaces every rule with `rules`. */
  replaceRulesInTransaction(
    tx: Database,
    rules: readonly EnquiryRoutingRule[],
    updatedByUserId: string,
  ): Promise<void>;
}
