import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readDataEnvelope, readJsonBody, safeReadData } from "@/lib/data/http/envelope";
import {
  enquiryAssigneesSchema,
  enquiryHistorySchema,
  enquiryListPageSchema,
  enquiryRoutingSchema,
  enquiryViewSchema,
  quarantineListPageSchema,
  quarantineMessageSchema,
  replyDraftViewSchema,
} from "./admin-enquiries.schema";
import type {
  EnquiryAssignee,
  EnquiryHistoryEntry,
  EnquiryListPage,
  EnquiryRule,
  EnquiryView,
  QuarantineListPage,
  QuarantineMessage,
  ReplyDraftView,
} from "./admin-enquiries.schema";

/** One page of the Enquiries list; throws when the Bid API does not answer. */
export async function getAdminEnquiries(query: URLSearchParams): Promise<EnquiryListPage> {
  const res = await authedServerFetch(`/admin/enquiries?${query.toString()}`);
  if (res.status === 403) throw new Error("forbidden");
  if (!res.ok) throw new Error(`Enquiries unavailable: ${res.status}`);
  return readDataEnvelope(await readJsonBody(res), enquiryListPageSchema, "GET /admin/enquiries");
}

/** One enquiry by reference or id; null when there is none or the person may not see it. */
export async function getAdminEnquiry(ref: string): Promise<EnquiryView | null> {
  const res = await authedServerFetch(`/admin/enquiries/${encodeURIComponent(ref)}`);
  return safeReadData(res, enquiryViewSchema, {
    context: "GET /admin/enquiries/:ref",
    nullStatuses: [404],
    notOkMessage: (status) => (status === 403 ? "forbidden" : `Enquiry unavailable: ${status}`),
  });
}

/**
 * The person's saved reply draft and who else is writing one. Null when the Bid API does not
 * answer: the page opens with an empty box rather than not at all.
 */
export async function getReplyDraft(enquiryId: string): Promise<ReplyDraftView | null> {
  const res = await authedServerFetch(
    `/admin/enquiries/${encodeURIComponent(enquiryId)}/reply-draft`,
  ).catch(() => null);
  if (!res?.ok) return null;
  return readDataEnvelope(
    await readJsonBody(res),
    replyDraftViewSchema,
    "GET /admin/enquiries/:id/reply-draft",
  );
}

/** The staff an enquiry may be given to. Empty when the Bid API does not answer. */
export async function getEnquiryAssignees(): Promise<EnquiryAssignee[]> {
  const res = await authedServerFetch("/admin/enquiry-assignees").catch(() => null);
  if (!res?.ok) return [];
  return readDataEnvelope(
    await readJsonBody(res),
    enquiryAssigneesSchema,
    "GET /admin/enquiry-assignees",
  ).assignees;
}

/** Who receives each department's enquiries. Empty when the Bid API does not answer. */
export async function getEnquiryRouting(): Promise<EnquiryRule[]> {
  const res = await authedServerFetch("/admin/enquiry-routing").catch(() => null);
  if (!res?.ok) return [];
  return readDataEnvelope(
    await readJsonBody(res),
    enquiryRoutingSchema,
    "GET /admin/enquiry-routing",
  ).rules;
}

/** The audit trail's assignments and status changes for one enquiry; null when it cannot be read. */
export async function getEnquiryHistory(ref: string): Promise<EnquiryHistoryEntry[] | null> {
  const res = await authedServerFetch(`/admin/enquiries/${encodeURIComponent(ref)}/history`).catch(
    () => null,
  );
  if (!res?.ok) return null;
  return readDataEnvelope(
    await readJsonBody(res),
    enquiryHistorySchema,
    "GET /admin/enquiries/:ref/history",
  ).entries;
}

/** One page of held inbound mail; throws when the Bid API does not answer. */
export async function getEnquiryQuarantine(query: URLSearchParams): Promise<QuarantineListPage> {
  const res = await authedServerFetch(`/admin/enquiry-quarantine?${query.toString()}`);
  if (res.status === 403) throw new Error("forbidden");
  if (!res.ok) throw new Error(`Held email unavailable: ${res.status}`);
  return readDataEnvelope(
    await readJsonBody(res),
    quarantineListPageSchema,
    "GET /admin/enquiry-quarantine",
  );
}

/** One held mail; null when there is none or the person may not see it. */
export async function getQuarantinedMessage(id: string): Promise<QuarantineMessage | null> {
  const res = await authedServerFetch(`/admin/enquiry-quarantine/${encodeURIComponent(id)}`);
  return safeReadData(res, quarantineMessageSchema, {
    context: "GET /admin/enquiry-quarantine/:id",
    nullStatuses: [404, 400],
    notOkMessage: (status) => (status === 403 ? "forbidden" : `Held email unavailable: ${status}`),
  });
}
