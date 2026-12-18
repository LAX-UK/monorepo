/**
 * RFC 5322 message ids for the `In-Reply-To` and `References` headers.
 *
 * These values come from stored mail (a client's own `Message-ID`), so they are checked before
 * they reach a header: one `<local@domain>` id each, no whitespace or control characters, and
 * caps on length and count. Anything else is refused, never repaired.
 */

/** One id is far below RFC 5322's 998-character line limit; real ids are about 40 to 80. */
export const MAX_MESSAGE_ID_LENGTH = 255;
/** The most ids a `References` header carries (the design caps a thread's chain at 10). */
export const MAX_REFERENCE_IDS = 10;

const LOCAL_PART = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/;
const DOMAIN_PART = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;

/** True for a single `<local@domain>` id and nothing else. */
export function isValidMessageId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 5 || value.length > MAX_MESSAGE_ID_LENGTH) return false;
  if (!value.startsWith("<") || !value.endsWith(">")) return false;
  const inner = value.slice(1, -1);
  const at = inner.indexOf("@");
  if (at < 1 || at !== inner.lastIndexOf("@")) return false;
  return LOCAL_PART.test(inner.slice(0, at)) && DOMAIN_PART.test(inner.slice(at + 1));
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
