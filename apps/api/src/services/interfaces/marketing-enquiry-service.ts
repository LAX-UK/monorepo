import type {
  EnquiryCloseReason,
  EnquiryIntent,
  EnquiryReplyDeliveryStatus,
  EnquiryRoutingRule,
  EnquiryStatus,
  EnquiryTransitionRefusal,
  EnquiryViewer,
  InboundDkimResult,
  InboundMatchMethod,
  InboundQuarantineReason,
  InboundSpfResult,
  LotEnquiryNow,
  LotEnquirySnapshot,
} from "@auction/domain";
import type {
  EnquiryAttachmentRecord,
  EnquiryStatusCounts,
  InboundAttachmentMetadata,
  MarketingEnquiryRecord,
  PrivateSaleEnquiryDetail,
  UploadOwner,
} from "@auction/persistence/interfaces";
import type {
  AdminEnquiryListQuery,
  AdminEnquiryPatch,
  AdminEnquiryReply,
  EnquiryIntakeInput,
} from "@auction/validators";
import type { EnquiryAssignee } from "../marketing-enquiry/enquiry-assignee-directory.js";
import type { EnquirerAccount } from "../marketing-enquiry/enquiry-intake.mapper.js";

export type EnquiryNoteView = {
  id: string;
  authorUserId: string | null;
  body: string;
  createdAt: string;
};

/** A reply the client emailed back, as staff read it on the thread. Plain text only. */
export type EnquiryEmailReplyView = {
  id: string;
  receivedAt: string;
  subject: string;
  body: string;
  /** Name, type and size of each file; the files themselves were not kept. */
  attachments: InboundAttachmentMetadata[];
  /** `staff` when a person attached it from quarantine. */
  matchedBy: InboundMatchMethod;
  spfResult: InboundSpfResult | null;
  dkimResult: InboundDkimResult | null;
  /** Attached by staff only: why it was held before a person attached it. */
  heldReason: InboundQuarantineReason | null;
  /** Attached by staff only: the reason the person gave for attaching it. */
  reviewReason: string | null;
  /**
   * Whether it is verified as coming from this enquiry's client: from the client's address, with
   * aligned SPF or DKIM passing. Always true for a reply that joined the thread on its own.
   */
  senderVerified: boolean;
  /** Attached by staff only: it came from an address other than the client's. */
  fromOtherAddress: boolean;
};

/**
 * A reply staff sent, with how its email is doing: the text staff wrote (as the thread shows it),
 * ids and the status. The address and the provider's reports stay where they are.
 */
export type EnquiryStaffReplyView = {
  /** The reply's message id on the thread. */
  id: string;
  outboxId: string | null;
  sentByUserId: string | null;
  sentAt: string;
  /** What staff wrote, without the greeting, signature or footer the email adds. */
  body: string;
  status: EnquiryReplyDeliveryStatus;
  /** Whether the client reported this reply as spam: a complaint among its own delivery reports. */
  reportedAsSpam: boolean;
  /** Whether Try again would be accepted now, by the same rules the retry applies. */
  canRetry: boolean;
};

/**
 * The lot a lot enquiry is about. Everything but `now` is the snapshot taken when the enquiry
 * was sent; `now` is read live and is the only part that follows later changes.
 */
export type MarketingEnquiryLotView = LotEnquirySnapshot & {
  /** Null once the lot is deleted; the snapshot stays. */
  lotId: string | null;
  now: LotEnquiryNow;
};

/** What staff read when they open an enquiry. */
export type MarketingEnquiryView = {
  id: string;
  reference: string;
  intent: EnquiryIntent;
  topic: string;
  topicLabel: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  sourcePage: string | null;
  status: EnquiryStatus;
  closeReason: EnquiryCloseReason | null;
  departmentSlug: string | null;
  assignedToUserId: string | null;
  /** The signed-in account that sent it; null for a guest. */
  userId: string | null;
  legalEntityId: string | null;
  marketingOptIn: boolean;
  /** Send this back with a change; a change made against an older version is refused. */
  version: number;
  receivedAt: string;
  handledAt: string | null;
  /** When the promised reply is due: two business days after the enquiry arrived. */
  replyDueAt: string;
  /** Where the status may go next. */
  nextStatuses: EnquiryStatus[];
  privateSale: PrivateSaleEnquiryDetail | null;
  /** Set for a lot enquiry: the lot as it was sent, and where it stands now. */
  lot: MarketingEnquiryLotView | null;
  attachments: EnquiryAttachmentRecord[];
  notes: EnquiryNoteView[];
  /** The client's emailed replies, oldest first. */
  replies: EnquiryEmailReplyView[];
  /** The replies staff sent, oldest first. Empty while `ENQUIRY_STAFF_REPLIES_ENABLED` is off. */
  staffReplies: EnquiryStaffReplyView[];
  /**
   * What this person sees of staff replies on this enquiry: `off` while the flag is off (the page
   * is as it was), `view_only` when they may read the thread but not answer it, `can_reply`
   * otherwise. The same rule the send applies (`canReplyToEnquiry`), not a copy of it.
   */
  staffReplyAccess: "off" | "view_only" | "can_reply";
  /**
   * The client's address is suppressed for replies (it bounced, or the client reported spam), so
   * the next reply to it would not be sent, whether or not a reply was sent before. False while
   * staff replies are off.
   */
  replyAddressBlocked: boolean;
  /** How this person's replies are signed (first name and team); null unless they may reply. */
  replySignature: EnquiryReplySignatureView | null;
  /** When the client replied and nobody has answered yet; null when nothing is waiting. */
  awaitingReplySince: string | null;
};

/** A row in the Enquiries list. The email is masked; the record shows it in full. */
export type MarketingEnquiryListItem = {
  id: string;
  reference: string;
  intent: EnquiryIntent;
  topicLabel: string;
  /** `Lot 12 · Title` for a lot enquiry; null for any other. */
  subject: string | null;
  name: string;
  maskedEmail: string;
  hasAccount: boolean;
  departmentSlug: string | null;
  assignedToUserId: string | null;
  status: EnquiryStatus;
  receivedAt: string;
  replyDueAt: string;
  /** When the client replied by email and nobody has answered yet. */
  awaitingReplySince: string | null;
  version: number;
};

export type MarketingEnquiryListPage = {
  items: MarketingEnquiryListItem[];
  nextCursor: string | null;
  /** How many enquiries sit in each status under the view and filters, apart from the status filter. */
  counts: EnquiryStatusCounts;
};

type HistoryBase = {
  id: string;
  at: string;
  actorUserId: string | null;
  /** From the identity directory; null when the person is not in it. */
  actorName: string | null;
};

/** One change to an enquiry, from the audit trail. Staff identifiers and codes only. */
export type EnquiryHistoryEntry = HistoryBase &
  (
    | {
        kind: "assigned";
        toUserId: string | null;
        fromUserId: string | null;
        toName: string | null;
        fromName: string | null;
      }
    | { kind: "status_changed"; from: string | null; to: string | null; closeReason: string | null }
    | { kind: "converted"; from: string | null }
  );

/** A short-lived link to one attachment. */
export type EnquiryAttachmentLink = {
  url: string;
  kind: "image" | "document";
  contentType: string;
  expiresInSec: number;
};

/** The person at the desk: who they are, what they may read, and whether they may hand work over. */
export type EnquiryStaffViewer = EnquiryViewer & {
  canAssign: boolean;
  canReply: boolean;
  /** The team their replies are signed with; the reply fallback when absent. */
  signatureTeam?: string;
};

export type EnquiryUpdateError =
  | "enquiry_not_found"
  | "assign_forbidden"
  | "assignee_invalid"
  | "stale_version"
  | EnquiryTransitionRefusal
  | "close_reason_without_status";

export type EnquiryUpdateResult =
  | { ok: true; enquiry: MarketingEnquiryView }
  | { ok: false; error: EnquiryUpdateError; currentVersion?: number };

export type MarketingEnquiryHandledResult =
  | { ok: true; enquiry: MarketingEnquiryView }
  | { ok: false; error: "enquiry_not_found" | "already_handled" };

export type MarketingEnquirySubmitted = {
  id: string;
  reference: string;
  /** When the promised reply is due: two business days after the enquiry arrived (ISO time). */
  replyBy: string;
};

/** The public side: the contact form and the enquiry page hand a message to the platform. */
export interface IMarketingEnquiryIntake {
  submit(input: EnquiryIntakeInput, sender?: EnquirySender): Promise<MarketingEnquirySubmitted>;
}

/** Who sent the enquiry: their account when signed in, and whose uploaded files may be attached. */
export type EnquirySender = {
  account?: EnquirerAccount | undefined;
  uploadOwner?: UploadOwner | undefined;
};

/** The staff side: list, open and work an enquiry. */
export interface IMarketingEnquiryDesk {
  list(viewer: EnquiryStaffViewer, query: AdminEnquiryListQuery): Promise<MarketingEnquiryListPage>;
  /** An enquiry by reference or id, or null when there is none or the viewer may not see it. */
  detail(viewer: EnquiryStaffViewer, ref: string): Promise<MarketingEnquiryView | null>;
  /** Assignments and status changes, oldest first; null when there is no such enquiry to the viewer. */
  history(viewer: EnquiryStaffViewer, ref: string): Promise<EnquiryHistoryEntry[] | null>;
  /** A signed link to one attachment, under the rule for opening the enquiry; the view is audited. */
  attachmentLink(
    viewer: EnquiryStaffViewer,
    ref: string,
    attachmentId: string,
  ): Promise<EnquiryAttachmentLink | null>;
  update(
    viewer: EnquiryStaffViewer,
    actorUserId: string,
    ref: string,
    patch: AdminEnquiryPatch,
  ): Promise<EnquiryUpdateResult>;
  /** Closes an open enquiry without a reason. Kept for the existing "Mark handled" button. */
  markHandled(
    viewer: EnquiryStaffViewer,
    id: string,
    actorUserId: string,
  ): Promise<MarketingEnquiryHandledResult>;
}

/** The staff member sending a reply, as the server knows them (never taken from the request). */
export type EnquiryReplySender = {
  userId: string;
  /** Their team as the client reads it in the signature: "Client services". From their roles. */
  signatureTeam?: string | undefined;
};

export type EnquiryReplyError =
  /** No such enquiry, or one this person may not see. */
  | "enquiry_not_found"
  /** They may see it but may not answer it. */
  | "reply_forbidden"
  | "enquiry_closed"
  | "enquiry_erased"
  /** Someone wrote on the thread after the newest message the person saw. */
  | "thread_changed"
  /** This message id belongs to another enquiry or another sender. */
  | "message_id_in_use"
  | "rate_limited"
  /** The rate limit counter cannot be reached: nothing is sent without it. */
  | "rate_limit_unavailable"
  /** The thread's reply address could not be made or did not check out. */
  | "reply_address_unavailable"
  /** Retry: no such staff reply on this enquiry. */
  | "reply_not_found"
  /** Retry: the reply's email is not one that failed, or can no longer be sent. */
  | "reply_not_retryable";

export type EnquiryReplyResult =
  | {
      ok: true;
      messageId: string;
      outboxId: string | null;
      /** The enquiry's status after the reply was queued. */
      status: EnquiryStatus;
      /** True when this send had already been made; nothing new was queued. */
      replayed: boolean;
    }
  | {
      ok: false;
      error: EnquiryReplyError;
      /** `thread_changed`: the newest message now on the thread, for the page to show. */
      newestMessageId?: string | null;
      /** `rate_limited`: seconds until the next try. */
      retryAfterSec?: number;
    };

/** How a reply is signed, as the email will carry it. */
export type EnquiryReplySignatureView = { name: string; team: string };

/** What the thread view reads about staff replies on one enquiry. */
export type EnquiryReplyThreadView = {
  /** Oldest first. */
  staffReplies: EnquiryStaffReplyView[];
  replyAddressBlocked: boolean;
  replySignature: EnquiryReplySignatureView | null;
};

/** How the replies staff sent are doing, for the enquiry thread (SR8). */
export interface IEnquiryReplyStatus {
  /** The viewer must already be allowed to see the enquiry. */
  forEnquiry(
    viewer: EnquiryStaffViewer,
    enquiry: MarketingEnquiryRecord,
  ): Promise<EnquiryReplyThreadView>;
}

export type EnquiryReplyDraftError =
  | "enquiry_not_found"
  | "reply_forbidden"
  | "enquiry_closed"
  | "enquiry_erased"
  /** Saving faster than a person types; the page tries again. */
  | "rate_limited";

/** A colleague who has a reply started on the enquiry. Their text is never part of this. */
export type EnquiryReplyDraftPresenceView = {
  /** First name; "A colleague" when the account has none. */
  name: string;
  /** When they last saved (ISO time). */
  savedAt: string;
};

/** What the composer needs when it opens or checks in. */
export type EnquiryReplyDraftView = {
  /** This person's own draft; null when they have none. */
  draft: { body: string; savedAt: string } | null;
  /** Others who saved a draft on this enquiry recently, most recent first. */
  others: EnquiryReplyDraftPresenceView[];
};

export type EnquiryReplyDraftResult =
  | { ok: true; view: EnquiryReplyDraftView }
  | { ok: false; error: EnquiryReplyDraftError; retryAfterSec?: number | undefined };

/** Replies staff have started and not sent: one per person per enquiry, saved as they type. */
export interface IEnquiryReplyDrafts {
  /** The person's own draft and who else is writing. */
  read(viewer: EnquiryStaffViewer, enquiryId: string): Promise<EnquiryReplyDraftResult>;
  /** Saves the person's draft (an empty text deletes it) and says who else is writing. */
  save(
    viewer: EnquiryStaffViewer,
    enquiryId: string,
    body: string,
  ): Promise<EnquiryReplyDraftResult>;
}

/** Staff answer the sender of an enquiry by email, from the enquiry page. */
export interface IEnquiryReplies {
  send(
    viewer: EnquiryStaffViewer,
    sender: EnquiryReplySender,
    enquiryId: string,
    input: AdminEnquiryReply,
  ): Promise<EnquiryReplyResult>;
  /**
   * Sends a reply again whose email failed for good ("Not sent"). The same text goes to the same
   * address from the same outbox row; the request names the reply and nothing else.
   */
  retry(
    viewer: EnquiryStaffViewer,
    sender: Pick<EnquiryReplySender, "userId">,
    enquiryId: string,
    messageId: string,
  ): Promise<EnquiryReplyResult>;
}

export type EnquiryRoutingError = "assignee_invalid";

export type EnquiryRoutingUpdateResult =
  | { ok: true; rules: EnquiryRoutingRule[] }
  | { ok: false; error: EnquiryRoutingError; userId: string };

/** Who receives each department's enquiries. */
export interface IEnquiryRouting {
  rules(): Promise<EnquiryRoutingRule[]>;
  /** The staff an enquiry may be given to, for the assignee and routing pickers. */
  assignees(): Promise<EnquiryAssignee[]>;
  replace(
    actorUserId: string,
    rules: readonly EnquiryRoutingRule[],
  ): Promise<EnquiryRoutingUpdateResult>;
}
