import type { ReplyDraftPresence } from "@/lib/data/http/admin-enquiries.schema";
import { formatEventTime } from "@/lib/ui/format";
import { REPLY_COPY } from "./enquiry-reply-copy";

/**
 * "Sam is writing a reply · saved 2 minutes ago", or the names of two or more colleagues; null
 * when nobody else has a reply started. A colleague's text is never part of it.
 */
export function replyPresenceText(others: readonly ReplyDraftPresence[], now: Date): string | null {
  const [first, second, ...rest] = others;
  if (!first) return null;
  const { draft } = REPLY_COPY;
  if (!second) return draft.writingOne(first.name, formatEventTime(first.savedAt, now));
  if (rest.length === 0) return draft.writingTwo(first.name, second.name);
  return draft.writingMany(first.name, second.name, rest.length);
}
