import type { EnquiryReplyDeliveryStatus } from "@auction/domain";
import { formatCount } from "@auction/ui/lax/count";
import type { ReplyFailureKind } from "./reply-failure-kind";

/**
 * The words staff read when they answer an enquiry from Bid admin: the composer, its dialogs, the
 * state of each reply and every way a send can fail. One place, so a line is reviewed once.
 */

/** The most a reply may hold, as the API counts it (characters, not UTF-16 units). */
export const REPLY_MAX_CHARS = 5000;
/** The counter appears from here. */
export const REPLY_COUNTER_FROM = 4500;

export const REPLY_COPY = {
  sectionTitle: "Replies",
  sectionDescription:
    "What the client emailed back and what staff answered, as plain text. Formatting and images are removed.",
  logLabel: (name: string) => `Email replies with ${name}`,
  empty: "No replies yet.",
  /** Who wrote it and which way it went, in text. The client's side is `REPLIES_COPY`'s. */
  channelStaff: "emailed to the client",
  staffRole: "Staff",
  you: "(you)",
  someone: "A colleague",
  formerStaff: "Former staff member",

  composerTitle: "Reply",
  composerTitleFor: (first: string | null) => `Reply to ${first ?? "the client"}`,
  fieldLabel: (first: string | null) => `Reply to ${first ?? "the client"}`,
  hint: "Plain text. Your signature and our footer are added.",
  counter: (count: number) => `${formatCount(count)} / ${formatCount(REPLY_MAX_CHARS)}`,
  toLabel: "To",
  toNote: "Sends as lax bid. Their answer comes back to this thread.",
  toAddress: (address: string) => `${address} (the address on this enquiry)`,
  preview: "Preview",
  hidePreview: "Hide preview",
  previewTitle: "How the client will see it",
  previewNote: "Read only. The subject and footer are added when it is sent.",
  previewSubject: "Subject",
  send: "Send reply",
  sendWorking: "Sending…",
  /** The shortcut opens the confirmation; it never sends. */
  shortcut: "to review",
  sentAs: "Sent as",
  tryAgain: "Try again",
  cancel: "Cancel",
  emailStatus: "Email status:",

  validation: {
    empty: "Write a reply before sending.",
    tooLong: `A reply is at most ${formatCount(REPLY_MAX_CHARS)} characters.`,
    unsendable: "The reply holds characters that cannot be sent.",
  },

  confirm: {
    title: "Send this reply?",
    to: "To",
    subject: "Subject",
    statusMove: "The enquiry moves to Waiting on client.",
    statusStays: (status: string) => `The enquiry stays ${status}.`,
    keepEditing: "Keep editing",
    send: "Send reply",
  },

  conflict: {
    title: "The thread changed",
    intro: (who: string, time: string) => `${who} replied at ${time}, after you started.`,
    introUnknown: "Someone wrote on this thread after you started.",
    keepEditing: "Keep editing",
    sendAnyway: "Send anyway",
    clientWho: (first: string | null) => first ?? "The client",
    colleagueWho: "A colleague",
  },

  queued: "Reply queued",
  retryQueued: "Trying that reply again",

  viewOnly: "You can read this thread. Replying needs enquiry work access.",
  noLongerReply: "You can no longer reply to this enquiry.",
  closed: "This enquiry is closed.",
  closedReopen: "Reopen to reply",
  closedFailure: "This enquiry was closed.",
  erased: "This enquiry was erased.",
  erasedPlain: "This enquiry was erased at the client's request, so it cannot be answered.",
  reopenSpam: {
    title: "Reopen this spam enquiry?",
    description:
      "It was closed as spam. Reopening it lets staff mail this address, so check it is a real person first.",
    confirm: "Reopen to reply",
  },
  unsentTitle: "Your unsent text",
  unsentNote: "It is kept here so you can copy it.",
  blockedAddress: "Replies to this address are blocked; phone the client.",

  /** The draft kept as the person types, and colleagues who have a reply started (never their text). */
  draft: {
    saving: "Saving draft…",
    saved: "Draft saved",
    notSaved: "Draft not saved",
    notSavedNote: "Keep typing. Your text stays on this page and we will try again.",
    writingOne: (name: string, saved: string) => `${name} is writing a reply · saved ${saved}`,
    writingTwo: (first: string, second: string) => `${first} and ${second} are writing a reply`,
    writingMany: (first: string, second: string, more: number) =>
      `${first}, ${second} and ${more} ${more === 1 ? "other is" : "others are"} writing a reply`,
    writingNote: "You can still write; whoever sends first, the other sees the thread has changed.",
  },

  /** Above the thread, for the latest reply that did not arrive. The message itself carries Try again. */
  banner: {
    notSentTitle: (first: string | null) =>
      `The last reply to ${first ?? "the client"} was not sent`,
    notSentBody: "Try again on the message below, or phone the client.",
    notSentNoRetry: "Phone the client.",
    bouncedTitle: (first: string | null) => `The last reply to ${first ?? "the client"} bounced`,
    bouncedBody: "This email bounced. Phone the client instead.",
  },
} as const;

/**
 * What each way a send can fail says: in the composer (`send`, null where the screen speaks for
 * itself) and under the thread after Try again (`retry`). One table, so a line is reviewed once.
 * A kind that cannot happen on a path has no line for it: the type makes the field absent there,
 * so a line for it cannot be added by mistake. A kind that does turn up anyway says the generic
 * `other` line.
 */
type ReplyFailureLines = {
  [K in ReplyFailureKind]: (K extends "retry_not_allowed"
    ? { send?: never }
    : { send: string | null }) &
    (K extends "validation" ? { retry?: never } : { retry: string });
};

export const REPLY_FAILURE_COPY: Readonly<ReplyFailureLines> = {
  /** Shown inline under the box; a send has no Try again to fail. */
  validation: { send: null },
  /** The composer turns view only and says so itself. */
  forbidden: { send: null, retry: REPLY_COPY.noLongerReply },
  closed: { send: REPLY_COPY.closedFailure, retry: REPLY_COPY.closedFailure },
  erased: { send: REPLY_COPY.erased, retry: REPLY_COPY.erased },
  rate_limited: {
    send: "Too many replies. Wait a few minutes.",
    retry: "Too many replies. Wait a few minutes.",
  },
  network: {
    send: "Your reply was not sent. Your text is kept.",
    retry: "That reply could not be sent again. Try again in a moment.",
  },
  not_found: {
    send: "This enquiry no longer exists, or you can't open it.",
    retry: "This enquiry no longer exists, or you can't open it.",
  },
  /** An earlier try with the same id was committed, with other words. */
  already_sent: {
    send: "An earlier version of this reply was already sent. Check the thread before sending again.",
    retry:
      "An earlier version of this reply was already sent. Check the thread before sending again.",
  },
  /** Only Try again meets this: the API will not send that reply again. */
  retry_not_allowed: { retry: "That reply can't be sent again." },
  other: {
    send: "Your reply was not sent. Your text is kept.",
    retry: "That reply could not be sent again. Try again in a moment.",
  },
};

export function replyFailureText(
  failure: { kind: ReplyFailureKind },
  context: "send" | "retry",
): string | null {
  const lines: { send?: string | null; retry?: string } = REPLY_FAILURE_COPY[failure.kind];
  if (context === "send") {
    return lines.send === undefined ? REPLY_FAILURE_COPY.other.send : lines.send;
  }
  return lines.retry ?? REPLY_FAILURE_COPY.other.retry;
}

/** What a status shows: words, an icon name, and a tone for the colour that backs the words. */
export type ReplyStatusIcon =
  | "sending"
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "blocked"
  | "not_sent";

export type ReplyStatusPresentation = {
  label: string;
  /** A second line, or null when the label says it all. */
  detail: string | null;
  tone: "neutral" | "success" | "warning" | "danger";
  icon: ReplyStatusIcon;
  /** Said aloud, once, through the page's live region when a reply arrives at this status. */
  announce: boolean;
};

/** The client's own complaint on this reply: the one case that can say they reported it. */
const REPORTED_AS_SPAM = "The client reported it as spam; their address is now blocked.";
/** The address is blocked now, for a reason this reply's own reports do not name. */
const BLOCKED_AFTER_DELIVERY = "Replies to this address are now blocked.";

export const REPLY_STATUS_COPY: Readonly<
  Record<EnquiryReplyDeliveryStatus, ReplyStatusPresentation>
> = {
  sending: { label: "Sending", detail: null, tone: "neutral", icon: "sending", announce: false },
  sent: { label: "Sent", detail: null, tone: "neutral", icon: "sent", announce: false },
  delivered: {
    label: "Delivered",
    detail: null,
    tone: "success",
    icon: "delivered",
    announce: false,
  },
  delayed: {
    label: "Delayed. Postmark is still trying.",
    detail: null,
    tone: "warning",
    icon: "delayed",
    announce: false,
  },
  // What to do about a bounce or a reply that was not sent is said once, in the banner above the
  // thread; the message says only what happened to it.
  bounced: { label: "Bounced", detail: null, tone: "danger", icon: "bounced", announce: true },
  blocked: {
    label: "Not sent: this address bounced before.",
    detail: null,
    tone: "danger",
    icon: "blocked",
    announce: false,
  },
  not_sent: { label: "Not sent", detail: null, tone: "danger", icon: "not_sent", announce: true },
};

/** What is known about the address, beside the reply's own status. */
export type ReplyAddressFacts = {
  /** Replies to the client's address are blocked now, for whatever reason. */
  addressBlocked: boolean;
  /** This is the newest reply: a block with no complaint of its own is told once, here. */
  newest: boolean;
  /** This reply's own delivery reports hold a spam complaint. */
  reportedAsSpam: boolean;
};

/**
 * The words under a reply. A reply that was delivered to an address that is blocked now keeps
 * Delivered as its one label and says what followed beneath it: that the client reported this
 * reply as spam only when its own reports say so, else only that replies are blocked (a bounce
 * from another email and a manual suppression block an address too).
 */
export function replyStatusPresentation(
  status: EnquiryReplyDeliveryStatus,
  facts: ReplyAddressFacts,
): ReplyStatusPresentation {
  const base = REPLY_STATUS_COPY[status];
  if (status !== "delivered") return base;
  if (!facts.addressBlocked) return base;
  if (facts.reportedAsSpam) return { ...base, tone: "warning", detail: REPORTED_AS_SPAM };
  if (facts.newest) {
    return { ...base, tone: "warning", detail: BLOCKED_AFTER_DELIVERY };
  }
  return base;
}

/** What is said aloud when a reply arrives at a status that did not reach the client; else null. */
export function replyStatusAnnouncement(
  status: EnquiryReplyDeliveryStatus,
  clientFirstName: string | null,
): string | null {
  if (!REPLY_STATUS_COPY[status].announce) return null;
  return status === "bounced"
    ? REPLY_COPY.banner.bouncedTitle(clientFirstName)
    : REPLY_COPY.banner.notSentTitle(clientFirstName);
}
