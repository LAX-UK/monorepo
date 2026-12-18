import type { EnquiryStaffReply, EnquiryView } from "@/lib/data/http/admin-enquiries.schema";
import { ERASED_ENQUIRY } from "@auction/domain";
import { REPLY_COPY, REPLY_MAX_CHARS } from "./enquiry-reply-copy";
import { firstNameOf, normaliseReplyBody } from "./enquiry-reply-preview";

/**
 * The thread as one list, newest last: what the client emailed and what staff answered. The API
 * orders the thread by when each message was written (then by id), so the newest message here is
 * the one a send names as "last seen".
 */
export type ThreadEntry =
  | { side: "client"; id: string; at: string }
  | { side: "staff"; id: string; at: string; reply: EnquiryStaffReply };

export function threadEntries(
  enquiry: Pick<EnquiryView, "replies" | "staffReplies">,
): ThreadEntry[] {
  const entries: ThreadEntry[] = [
    ...enquiry.replies.map((reply) => ({
      side: "client" as const,
      id: reply.id,
      at: reply.receivedAt,
    })),
    ...enquiry.staffReplies.map((reply) => ({
      side: "staff" as const,
      id: reply.id,
      at: reply.sentAt,
      reply,
    })),
  ];
  return entries.sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** The id of the newest message on the thread, or null when it has none. */
export function newestMessageId(
  enquiry: Pick<EnquiryView, "replies" | "staffReplies">,
): string | null {
  return threadEntries(enquiry).at(-1)?.id ?? null;
}

/** The client's latest message, for the quote in the preview; the enquiry's own text before any reply. */
export function latestClientMessage(enquiry: EnquiryView): { text: string; at: string } {
  const last = enquiry.replies.at(-1);
  return last
    ? { text: last.body, at: last.receivedAt }
    : { text: enquiry.message, at: enquiry.receivedAt };
}

export type ThreadBanner = {
  kind: "not_sent" | "bounced";
  /** The reply the banner is about. */
  replyId: string;
  canRetry: boolean;
};

/**
 * The latest reply that did not reach the client (Not sent or Bounced). It stays until a later
 * reply is delivered; nothing else clears it, and an older problem is covered by a newer reply.
 */
export function threadBanner(staffReplies: readonly EnquiryStaffReply[]): ThreadBanner | null {
  const ordered = [...staffReplies].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const reply = ordered[index];
    if (!reply) continue;
    if (reply.status === "delivered") return null;
    if (reply.status === "not_sent" || reply.status === "bounced") {
      return { kind: reply.status, replyId: reply.id, canRetry: reply.canRetry };
    }
  }
  return null;
}

/** Whether the client's address is blocked now: the newest reply says so, as the server reads it live. */
export function addressIsBlocked(staffReplies: readonly EnquiryStaffReply[]): boolean {
  return staffReplies.at(-1)?.addressBlocked ?? false;
}

export type ComposerView =
  /** The feature is off: nothing is drawn, the page is as it was. */
  | { kind: "off" }
  | { kind: "view_only" }
  | { kind: "erased" }
  | { kind: "closed"; canReopen: boolean; spam: boolean }
  | { kind: "blocked_address" }
  | { kind: "compose" };

/** Which of the composer's faces to show. Order matters: access first, then the enquiry's state. */
export function composerView(
  enquiry: Pick<
    EnquiryView,
    "staffReplyAccess" | "status" | "email" | "closeReason" | "staffReplies"
  >,
  options: { canReopen: boolean },
): ComposerView {
  if (enquiry.staffReplyAccess === "off") return { kind: "off" };
  if (enquiry.staffReplyAccess === "view_only") return { kind: "view_only" };
  if (enquiry.email === ERASED_ENQUIRY.email) return { kind: "erased" };
  if (enquiry.status === "closed") {
    return { kind: "closed", canReopen: options.canReopen, spam: enquiry.closeReason === "spam" };
  }
  if (addressIsBlocked(enquiry.staffReplies)) return { kind: "blocked_address" };
  return { kind: "compose" };
}

/** What is wrong with the text before it is sent, or null. Mirrors the API's own checks. */
export function replyTextProblem(text: string): string | null {
  const body = normaliseReplyBody(text);
  if (body.length === 0) return REPLY_COPY.validation.empty;
  if (Array.from(body).length > REPLY_MAX_CHARS) return REPLY_COPY.validation.tooLong;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check that refuses them
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body)) {
    return REPLY_COPY.validation.unsendable;
  }
  return null;
}

/** The first name the composer is addressed to: the client's, or null for a blank name. */
export function clientFirstName(enquiry: Pick<EnquiryView, "name">): string | null {
  return firstNameOf(enquiry.name);
}
