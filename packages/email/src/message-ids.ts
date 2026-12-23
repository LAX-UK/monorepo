/**
 * RFC 5322 message ids for the `In-Reply-To` and `References` headers.
 *
 * These values come from stored mail (a client's own `Message-ID`), so they are checked before
 * they reach a header: one `<local@domain>` id each, both sides RFC 5322 dot-atom text (no
 * whitespace or control characters), and caps on length and count. Anything else is refused, never repaired.
 */

/**
 * RFC 5322 would allow 998 characters, but real ids are 40 to 80; 255 keeps the header bounded
 * and is still far above anything a mail client generates.
 */
export const MAX_MESSAGE_ID_LENGTH = 255;
/** The most ids a `References` header carries (the design caps a thread's chain at 10). */
export const MAX_REFERENCE_IDS = 10;

/** RFC 5322 atext: letters, digits and ! # $ % & ' * + / = ? ^ _ ` { | } ~ - (no dot). */
const ATEXT = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
/** dot-atom: atext parts joined by single dots, none leading or trailing. Both sides of the @. */
const DOT_ATOM = `${ATEXT}(?:\\.${ATEXT})*`;
const MESSAGE_ID = new RegExp(`^<${DOT_ATOM}@${DOT_ATOM}>$`);

/** True for a single `<local@domain>` id and nothing else. */
export function isValidMessageId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 5 || value.length > MAX_MESSAGE_ID_LENGTH) return false;
  return MESSAGE_ID.test(value);
}

/** The `In-Reply-To` value, or null when it is missing or not one well-formed id. */
export function checkedInReplyTo(value: unknown): string | null {
  return isValidMessageId(value) ? value : null;
}

/**
 * The `References` value (ids joined by one space), or null when the list is empty, too long, or
 * holds anything but well-formed ids. One bad id refuses the whole header.
 */
export function checkedReferences(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_REFERENCE_IDS) return null;
  return value.every(isValidMessageId) ? value.join(" ") : null;
}
