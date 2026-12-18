import type { EnquiryReplyDeliveryStatus } from "@auction/domain";
import { formatCount } from "@auction/ui/lax/count";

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
  /** Who wrote it and which way it went, in text. */
  channelClient: "via email",
  channelStaff: "emailed to the client",
  clientRole: "Client",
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
  shortcut: "to send",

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
    intro: (who: string, time: string) => `${who} wrote at ${time}, after you started.`,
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

  failures: {
    rateLimited: "Too many replies. Wait a few minutes.",
    network: "Your reply was not sent. Your text is kept.",
    tryAgain: "Try again",
    notFound: "This enquiry no longer exists, or you can't open it.",
    other: "Your reply was not sent. Your text is kept.",
    retryFailed: "That reply could not be sent again. Try again in a moment.",
    retryNotAllowed: "That reply can't be sent again.",
  },

  banner: {
    notSentTitle: (first: string | null) =>
      `Your last reply to ${first ?? "the client"} was not sent`,
    notSentBody: "Try again, or phone the client.",
    notSentNoRetry: "Phone the client.",
    bouncedTitle: (first: string | null) => `Your last reply to ${first ?? "the client"} bounced`,
    bouncedBody: "This email bounced. Phone the client instead.",
  },
} as const;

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
  /** Said aloud as it appears: a reply that did not reach the client. */
  announce: boolean;
};

const BLOCKED_AFTER_DELIVERY = "Delivered, but replies to this address are now blocked.";

export const REPLY_STATUS_COPY: Readonly<
  Record<EnquiryReplyDeliveryStatus, ReplyStatusPresentation>
> = {
  sending: {
    label: "Sending",
    detail: null,
    tone: "neutral",
    icon: "sending",
    announce: false,
  },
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
  bounced: {
    label: "Bounced",
    detail: "This email bounced. Phone the client instead.",
    tone: "danger",
    icon: "bounced",
    announce: true,
  },
  blocked: {
    label: "Not sent: this address bounced before.",
    detail: null,
    tone: "danger",
    icon: "blocked",
    announce: false,
  },
  not_sent: {
    label: "Not sent",
    detail: null,
    tone: "danger",
    icon: "not_sent",
    announce: true,
  },
};

/** A reply that arrived although the address has since been blocked (a spam complaint). */
export function replyStatusPresentation(
  status: EnquiryReplyDeliveryStatus,
  addressBlocked: boolean,
): ReplyStatusPresentation {
  const base = REPLY_STATUS_COPY[status];
  if (status === "delivered" && addressBlocked) {
    return { ...base, tone: "warning", detail: BLOCKED_AFTER_DELIVERY };
  }
  return base;
}
