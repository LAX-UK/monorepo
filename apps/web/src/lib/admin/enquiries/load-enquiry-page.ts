import "server-only";

import {
  getAdminEnquiry,
  getEnquiryAssignees,
  getEnquiryHistory,
  getReplyDraft,
} from "@/lib/data/http/admin-enquiries.reader";
import type {
  EnquiryAssignee,
  EnquiryHistoryEntry,
  EnquiryView,
  ReplyDraftView,
} from "@/lib/data/http/admin-enquiries.schema";

export type EnquiryPageModel =
  | {
      kind: "ready";
      enquiry: EnquiryView;
      assignees: EnquiryAssignee[];
      /** Null when the audit trail could not be read; the page says so and shows the rest. */
      history: EnquiryHistoryEntry[] | null;
      /** The person's saved reply and who else is writing; null when none is read (or they may not reply). */
      replyDraft: ReplyDraftView | null;
    }
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "unavailable" };

/** One enquiry with the staff it can be handed to; the kind says why there is no record to show. */
export async function loadAdminEnquiryPage(ref: string): Promise<EnquiryPageModel> {
  try {
    const [enquiry, assignees, history] = await Promise.all([
      getAdminEnquiry(ref),
      getEnquiryAssignees(),
      getEnquiryHistory(ref),
    ]);
    if (!enquiry) return { kind: "not_found" };
    // Only someone who may answer has a draft, so nobody else costs the call.
    const replyDraft =
      enquiry.staffReplyAccess === "can_reply" ? await getReplyDraft(enquiry.id) : null;
    return { kind: "ready", enquiry, assignees, history, replyDraft };
  } catch (error) {
    return {
      kind: error instanceof Error && error.message === "forbidden" ? "forbidden" : "unavailable",
    };
  }
}
