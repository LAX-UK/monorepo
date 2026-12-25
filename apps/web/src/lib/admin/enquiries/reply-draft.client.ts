import type { ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";

/**
 * The browser's calls for the reply draft. They go to the page's own route handler, which passes
 * them to the Bid API. Plain `fetch`, not server actions: saving runs as people type, and an action
 * would put its id in the scripts of every page. A call that never got an answer has no status.
 */
const draftUrl = (enquiryId: string) =>
  `/admin/enquiries/${encodeURIComponent(enquiryId)}/reply-draft`;

/**
 * The shape the route answers with. Checked by hand, not with the zod schema: a runtime import of
 * the schema file would put it in scripts shared by every page.
 */
function isView(value: unknown): value is ReplyDraftView {
  if (typeof value !== "object" || value === null) return false;
  const { draft, others } = value as { draft?: unknown; others?: unknown };
  const draftOk =
    draft === null ||
    (typeof draft === "object" &&
      typeof (draft as { body?: unknown }).body === "string" &&
      typeof (draft as { savedAt?: unknown }).savedAt === "string");
  return (
    draftOk &&
    Array.isArray(others) &&
    others.every((o) => typeof o?.name === "string" && typeof o?.savedAt === "string")
  );
}

async function viewOf(res: Response): Promise<ActionResult<ReplyDraftView>> {
  const body = (await res.json().catch(() => null)) as { data?: unknown; error?: unknown } | null;
  if (!res.ok) {
    return actionFailure(
      "The draft was not saved.",
      undefined,
      res.status,
      typeof body?.error === "string" ? body.error : undefined,
    );
  }
  return isView(body?.data)
    ? actionSuccess(body.data)
    : actionFailure("The draft was not saved.", undefined, 502);
}

export async function saveReplyDraft(
  enquiryId: string,
  body: string,
  options: { keepalive?: boolean } = {},
): Promise<ActionResult<ReplyDraftView>> {
  const res = await fetch(draftUrl(enquiryId), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
    cache: "no-store",
    // Leaving the page: the browser finishes the call after the page is gone.
    ...(options.keepalive ? { keepalive: true } : {}),
  });
  return viewOf(res);
}

export async function readReplyDraft(enquiryId: string): Promise<ActionResult<ReplyDraftView>> {
  return viewOf(await fetch(draftUrl(enquiryId), { cache: "no-store" }));
}
