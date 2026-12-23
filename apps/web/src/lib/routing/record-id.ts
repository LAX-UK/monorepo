import { notFound } from "next/navigation";

const RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether a route segment has the shape of a record id. A link cut short in an email or a chat
 * does not, and such a page can only be "not found": the check runs before any read, so the
 * answer is a real 404 and never a failed read.
 */
export function isRecordId(segment: string): boolean {
  return RECORD_ID.test(segment);
}

/** A real 404 for a segment that cannot be a record id, decided before anything is read. */
export function requireRecordId(segment: string): void {
  if (!isRecordId(segment)) notFound();
}
