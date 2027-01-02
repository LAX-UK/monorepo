import {
  ENQUIRY_REPLY_MAX_QUOTE_LENGTH,
  type EnquiryReplySegment,
  enquiryGreeting,
  enquiryReplyLineSegments,
  enquiryReplyQuoteIntro,
  enquiryReplyQuotedExcerpt,
  enquiryReplySubject,
} from "@auction/domain";
import { Fragment, type ReactNode } from "react";
import { Divider } from "../components/Divider.js";
import { Layout } from "../components/Layout.js";
import { QuotedText } from "../components/QuotedText.js";
import { TextBlock } from "../components/TextBlock.js";
import { TextLink } from "../components/TextLink.js";
import type { TemplateVarsByName } from "../types.js";

type Vars = TemplateVarsByName["bid-enquiry-reply"];

/** The same subject on every reply, so mail clients group it with the acknowledgement. */
export const subject = ({ reference }: Vars) => enquiryReplySubject(reference);

/** The most of the client's last message the reply quotes back to them. */
export const MAX_QUOTE_LENGTH = ENQUIRY_REPLY_MAX_QUOTE_LENGTH;

/** One line of staff text, with `https://` links made clickable. Nothing else is parsed. */
function linkify(line: string): ReactNode[] {
  return enquiryReplyLineSegments(line).map((part: EnquiryReplySegment, index) =>
    part.kind === "link" ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered parts
      <TextLink href={part.url} key={index}>
        {part.url}
      </TextLink>
    ) : (
      part.text
    ),
  );
}

/** Text with its line breaks kept. */
function Lines({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return (
    <>
      {lines.map((line, index) => (
        // The lines never reorder: they are rendered once, from fixed text.
        // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered lines
        <Fragment key={index}>
          {index > 0 ? <br /> : null}
          {linkify(line)}
        </Fragment>
      ))}
    </>
  );
}

/**
 * A staff answer to an enquiry, sent as lax bid. The answer is the staff member's own text; the
 * greeting, signature, quote of the client's last message and footer are added here, so staff
 * cannot change them. The `Reply-To` (this thread's address) is set by the sender.
 */
export default function BidEnquiryReplyEmail(vars: Vars) {
  const { reference, body, signatureName, signatureTeam, quotedText, quotedAt, privacyUrl } = vars;
  const quote = quotedText?.trim() ? enquiryReplyQuotedExcerpt(quotedText.trim()) : null;
  return (
    <Layout
      category="account"
      eyebrow="Your enquiry"
      preview={`A reply to your enquiry. Your reference is ${reference}.`}
      privacyUrl={privacyUrl}
      footerReason={`Reply to this email to answer. Your reference is ${reference}. You are receiving this because you sent an enquiry on lax bid.`}
      title="A reply to your enquiry"
    >
      <TextBlock>{enquiryGreeting(vars.recipientName, "Hello")}</TextBlock>
      <TextBlock>
        <Lines text={body} />
      </TextBlock>
      <TextBlock>
        {signatureName}
        <br />
        {signatureTeam}, lax bid
      </TextBlock>
      {quote ? (
        <>
          <Divider />
          <QuotedText intro={enquiryReplyQuoteIntro(quotedAt)}>
            <Lines text={quote} />
          </QuotedText>
        </>
      ) : null}
    </Layout>
  );
}
