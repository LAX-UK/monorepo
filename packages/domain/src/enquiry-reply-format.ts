import { LONDON_TIME_ZONE, formatDayMonthOnly } from "@auction/datetime";
import { type StaffRoles, laxStaffRoleOption, primaryStaffRole } from "@auction/types";
import { firstNameOf } from "./consignment-inbox.js";

/**
 * The words and shapes of a staff reply to an enquiry, in one place: the greeting, the subject,
 * the signature, how the text is split into lines and links, and the quote of the client's last
 * message. The `bid-enquiry-reply` email, the API and the Bid admin preview all use these, so the
 * preview staff read is the email the client gets. Pure rules only: no React, no server code.
 */

/** The subject of every reply on a thread; it matches the acknowledgement so mail clients group them. */
export function enquiryReplySubject(reference: string): string {
  return `Re: Your enquiry (${reference})`;
}

/** "Dear Daniel," or "Hello Alex,"; "Hello," when there is no name to use. */
export function enquiryGreeting(
  recipientName: string | null | undefined,
  salutation: "Dear" | "Hello",
): string {
  const first = firstNameOf(recipientName);
  return first ? `${salutation} ${first},` : "Hello,";
}

/** The signature name when a staff account has no usable name. */
export const ENQUIRY_SIGNATURE_FALLBACK_NAME = "The team";
/** The signature team when the sender holds no role the Bid list knows. */
export const ENQUIRY_SIGNATURE_FALLBACK_TEAM = "Client services";

/** How a reply is signed: the sender's first name and their team. */
export type EnquiryReplySignature = { name: string; team: string };

/** The team in a signature: the label of the sender's first Bid role, else the fallback. */
export function enquirySignatureTeamOf(staffRoles: StaffRoles | undefined): string {
  const role = primaryStaffRole(staffRoles ?? []);
  return (role ? laxStaffRoleOption("bid", role)?.label : null) ?? ENQUIRY_SIGNATURE_FALLBACK_TEAM;
}

/**
 * The signature for a sender, from their account name and the team already worked out from their
 * roles ({@link enquirySignatureTeamOf}); each falls back to the team's own words.
 */
export function enquiryReplySignatureOf(
  accountName: string | null | undefined,
  team: string | null | undefined,
): EnquiryReplySignature {
  return {
    name: firstNameOf(accountName) ?? ENQUIRY_SIGNATURE_FALLBACK_NAME,
    team: team ?? ENQUIRY_SIGNATURE_FALLBACK_TEAM,
  };
}

/** The most of the client's last message a reply quotes back to them. */
export const ENQUIRY_REPLY_MAX_QUOTE_LENGTH = 1000;

const URL_PATTERN = /https:\/\/[^\s<>"]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

export type EnquiryReplySegment = { kind: "text"; text: string } | { kind: "link"; url: string };

/** One line of text with its `https://` links picked out, trailing punctuation left outside. */
export function enquiryReplyLineSegments(line: string): EnquiryReplySegment[] {
  const parts: EnquiryReplySegment[] = [];
  let last = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING_PUNCTUATION, "");
    if (start > last) parts.push({ kind: "text", text: line.slice(last, start) });
    parts.push({ kind: "link", url });
    last = start + url.length;
  }
  if (last < line.length) parts.push({ kind: "text", text: line.slice(last) });
  return parts;
}

/** Text split into lines (line breaks kept), each as segments. */
export function enquiryReplyTextLines(text: string): EnquiryReplySegment[][] {
  return text.replace(/\r\n?/g, "\n").split("\n").map(enquiryReplyLineSegments);
}

/** The body as the server stores it: line endings normalised and trimmed. */
export function normaliseEnquiryReplyBody(text: string): string {
  return text.replace(/\r\n?/g, "\n").trim();
}

/** At most {@link ENQUIRY_REPLY_MAX_QUOTE_LENGTH} characters, cut by code point so an emoji is never split. */
export function enquiryReplyQuotedExcerpt(text: string): string {
  const characters = Array.from(text);
  return characters.length > ENQUIRY_REPLY_MAX_QUOTE_LENGTH
    ? `${characters.slice(0, ENQUIRY_REPLY_MAX_QUOTE_LENGTH).join("").trimEnd()}…`
    : text;
}

/** "On 12 Dec you wrote:", or "You wrote:" when the time is missing or not a date. */
export function enquiryReplyQuoteIntro(quotedAt: string | null | undefined): string {
  const at = quotedAt ? new Date(quotedAt) : null;
  return at && !Number.isNaN(at.getTime())
    ? `On ${formatDayMonthOnly(at, LONDON_TIME_ZONE)} you wrote:`
    : "You wrote:";
}
