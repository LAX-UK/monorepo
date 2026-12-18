import {
  type EnquiryReplySegment,
  type EnquiryReplySignature,
  enquiryGreeting,
  enquiryReplyQuoteIntro,
  enquiryReplyQuotedExcerpt,
  enquiryReplyTextLines,
  normaliseEnquiryReplyBody,
} from "@auction/domain";

/**
 * What the client will read, built by the shared rules of the `bid-enquiry-reply` email
 * (`@auction/domain`): the greeting from the first word of their name, the staff text with its
 * line breaks and `https://` links, the signature, and a quote of their latest message cut to
 * 1,000 characters. The email, the API and this preview import the same functions.
 */

export type ReplyPreviewInput = {
  recipientName: string;
  /** What staff typed. */
  body: string;
  /** The sender's first name and team: the server's own, so the preview is not a guess. */
  signature: EnquiryReplySignature;
  /** The client's latest message. */
  quote: { text: string; at: string } | null;
};

export type ReplyPreview = {
  greeting: string;
  body: EnquiryReplySegment[][];
  signature: [string, string];
  quote: { intro: string; text: EnquiryReplySegment[][] } | null;
};

export function buildReplyPreview(input: ReplyPreviewInput): ReplyPreview {
  const quoteText = input.quote?.text.trim() ?? "";
  return {
    greeting: enquiryGreeting(input.recipientName, "Hello"),
    body: enquiryReplyTextLines(normaliseEnquiryReplyBody(input.body)),
    signature: [input.signature.name, `${input.signature.team}, lax bid`],
    quote:
      input.quote && quoteText
        ? {
            intro: enquiryReplyQuoteIntro(input.quote.at),
            text: enquiryReplyTextLines(enquiryReplyQuotedExcerpt(quoteText)),
          }
        : null,
  };
}
