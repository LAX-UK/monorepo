/** The longest Message-ID kept, as RFC 5322 allows a header line of 998 characters. */
export const RFC_MESSAGE_ID_MAX_CHARS = 998;

/** RFC 5322 atext: letters, digits and ! # $ % & ' * + / = ? ^ _ ` { | } ~ - (no dot, no comma, quote, bracket, colon, semicolon or backslash). */
const ATEXT = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
/** RFC 5322 dot-atom: atext parts joined by single dots, none leading or trailing. */
const DOT_ATOM = `${ATEXT}(?:\\.${ATEXT})*`;
const SAFE_MESSAGE_ID = new RegExp(`^<${DOT_ATOM}@${DOT_ATOM}>$`);

/**
 * The one rule for a Message-ID that is safe to quote in `In-Reply-To` and `References`: exactly
 * one `<local@domain>` where both sides are RFC 5322 dot-atom text, at most 998 characters. The
 * inbound service stores only ids that pass; the sender accepts only ids that pass.
 */
export function isSafeMessageId(value: string | null | undefined): value is string {
  return (
    typeof value === "string" &&
    value.length <= RFC_MESSAGE_ID_MAX_CHARS &&
    SAFE_MESSAGE_ID.test(value)
  );
}
