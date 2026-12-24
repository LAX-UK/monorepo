import type { ReplyDraftPresence } from "@/lib/data/http/admin-enquiries.schema";
import { REPLY_COPY } from "./enquiry-reply-copy";

/**
 * "just now", "2 minutes ago", "an hour ago": the wording `formatEventTime` gives. Kept here, not
 * imported, because that module is shared with every page and one more user of it keeps it in the
 * scripts every page starts with. A draft is listed for 15 minutes only, so there are no days.
 */
function savedAgo(savedAt: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(savedAt).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  const rtf = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
  return minutes < 60
    ? rtf.format(-minutes, "minute")
    : rtf.format(-Math.floor(minutes / 60), "hour");
}

/**
 * "Sam is writing a reply · saved 2 minutes ago", or the names of two or more colleagues; null
 * when nobody else has a reply started. A colleague's text is never part of it.
 */
export function replyPresenceText(others: readonly ReplyDraftPresence[], now: Date): string | null {
  const [first, second, ...rest] = others;
  if (!first) return null;
  const { draft } = REPLY_COPY;
  if (!second) return draft.writingOne(first.name, savedAgo(first.savedAt, now));
  if (rest.length === 0) return draft.writingTwo(first.name, second.name);
  return draft.writingMany(first.name, second.name, rest.length);
}
