import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { LONDON_TIME_ZONE, formatDayMonthOnly } from "@auction/datetime";
import { Link, Text } from "@react-email/components";
import { Fragment, type ReactNode } from "react";
import { Divider } from "../components/Divider.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

type Vars = TemplateVarsByName["bid-enquiry-reply"];

/** The same subject on every reply, so mail clients group it with the acknowledgement. */
export const subject = ({ reference }: Vars) => `Re: Your enquiry (${reference})`;

/** The most of the client's last message the reply quotes back to them. */
export const MAX_QUOTE_LENGTH = 1000;

const URL_PATTERN = /https:\/\/[^\s<>"]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

/** One line of staff text, with `https://` links made clickable. Nothing else is parsed. */
function linkify(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of line.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING_PUNCTUATION, "");
    if (start > last) parts.push(line.slice(last, start));
    parts.push(
      <Link href={url} key={start} style={link}>
        {url}
      </Link>,
    );
    last = start + url.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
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

function greeting(recipientName: string | undefined): string {
  const first = recipientName?.trim().split(/\s+/)[0];
  return first ? `Hello ${first},` : "Hello,";
}

function quoted(text: string): string {
  return text.length > MAX_QUOTE_LENGTH ? `${text.slice(0, MAX_QUOTE_LENGTH).trimEnd()}…` : text;
}

/**
 * A staff answer to an enquiry, sent as lax bid. The answer is the staff member's own text; the
 * greeting, signature, quote of the client's last message and footer are added here, so staff
 * cannot change them. The `Reply-To` (this thread's address) is set by the sender.
 */
export default function BidEnquiryReplyEmail(vars: Vars) {
  const { reference, body, signatureName, signatureTeam, quotedText, quotedAt, privacyUrl } = vars;
  const quote = quotedText?.trim() ? quoted(quotedText.trim()) : null;
  return (
    <Layout
      category="account"
      eyebrow="Your enquiry"
      preview={`A reply to your enquiry. Your reference is ${reference}.`}
      privacyUrl={privacyUrl}
      footerReason={`Reply to this email to answer. Your reference is ${reference}. You are receiving this because you sent an enquiry on lax bid.`}
      title="A reply to your enquiry"
    >
      <TextBlock>{greeting(vars.recipientName)}</TextBlock>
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
          <Text style={quoteIntro}>
            {quotedAt
              ? `On ${formatDayMonthOnly(new Date(quotedAt), LONDON_TIME_ZONE)} you wrote:`
              : "You wrote:"}
          </Text>
          <Text style={quoteBody}>
            <Lines text={quote} />
          </Text>
        </>
      ) : null}
    </Layout>
  );
}

const link = {
  color: COLORS.link,
  textDecoration: "underline",
};

const quoteIntro = {
  color: COLORS.textMuted,
  fontFamily: FONT_STACK_BODY,
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 6px",
};

const quoteBody = {
  borderLeft: `3px solid ${COLORS.borderSoft}`,
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 14px",
  padding: "0 0 0 12px",
};
