import { LONDON_TIME_ZONE, formatDayMonthOnly } from "@auction/datetime";

/**
 * What the client will read, built by the rules of the `bid-enquiry-reply` email: the greeting
 * from the first word of their name, the staff text with its line breaks and `https://` links, the
 * signature, and a quote of their latest message cut to 1,000 characters. The email is the source
 * of truth; the preview tests pin the same outputs as that template's own render tests.
 */

export const REPLY_MAX_QUOTE_LENGTH = 1000;

const URL_PATTERN = /https:\/\/[^\s<>"]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

/** The subject of every reply on a thread: the email's own, so the confirmation can name it. */
export function replySubject(reference: string): string {
  return `Re: Your enquiry (${reference})`;
}

/** The first word of a name, or null when it is missing or blank. */
export function firstNameOf(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

/** "Hello Alex,", or "Hello," without a name. */
export function replyGreeting(recipientName: string | null | undefined): string {
  const first = firstNameOf(recipientName);
  return first ? `Hello ${first},` : "Hello,";
}

export type LineSegment = { kind: "text"; text: string } | { kind: "link"; url: string };

/** One line of text with its `https://` links picked out, trailing punctuation left outside. */
export function lineSegments(line: string): LineSegment[] {
  const parts: LineSegment[] = [];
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
export function textLines(text: string): LineSegment[][] {
  return text.replace(/\r\n?/g, "\n").split("\n").map(lineSegments);
}

/** At most {@link REPLY_MAX_QUOTE_LENGTH} characters, cut by code point. */
export function quotedExcerpt(text: string): string {
  const characters = Array.from(text);
  return characters.length > REPLY_MAX_QUOTE_LENGTH
    ? `${characters.slice(0, REPLY_MAX_QUOTE_LENGTH).join("").trimEnd()}…`
    : text;
}

/** "On 12 Dec you wrote:", or "You wrote:" when the time is not a date. */
export function quoteIntro(quotedAt: string | null | undefined): string {
  const at = quotedAt ? new Date(quotedAt) : null;
  return at && !Number.isNaN(at.getTime())
    ? `On ${formatDayMonthOnly(at, LONDON_TIME_ZONE)} you wrote:`
    : "You wrote:";
}

export type ReplyPreviewInput = {
  recipientName: string;
  /** What staff typed. */
  body: string;
  /** The sender's first name and team: the server's, so the preview is not a guess. */
  signature: { name: string; team: string };
  /** The client's latest message. */
  quote: { text: string; at: string } | null;
};

export type ReplyPreview = {
  greeting: string;
  body: LineSegment[][];
  signature: [string, string];
  quote: { intro: string; text: LineSegment[][] } | null;
};

/** The body as the server stores it: line endings normalised and trimmed. */
export function normaliseReplyBody(text: string): string {
  return text.replace(/\r\n?/g, "\n").trim();
}

export function buildReplyPreview(input: ReplyPreviewInput): ReplyPreview {
  const quoteText = input.quote?.text.trim() ?? "";
  return {
    greeting: replyGreeting(input.recipientName),
    body: textLines(normaliseReplyBody(input.body)),
    signature: [input.signature.name, `${input.signature.team}, lax bid`],
    quote:
      input.quote && quoteText
        ? { intro: quoteIntro(input.quote.at), text: textLines(quotedExcerpt(quoteText)) }
        : null,
  };
}
