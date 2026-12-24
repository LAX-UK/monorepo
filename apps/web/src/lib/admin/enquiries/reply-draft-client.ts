import { type ReplyDraftView, replyDraftViewSchema } from "@/lib/data/http/admin-enquiries.schema";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";

/**
 * The browser's calls for the reply draft. They go to the page's own route handler, which passes
 * them to the Bid API. Plain `fetch`, not server actions: saving runs as people type, and an action
 * would put its id in the scripts of every page. A call that never got an answer has no status.
 */
const draftUrl = (enquiryId: string) =>
  `/admin/enquiries/${encodeURIComponent(enquiryId)}/reply-draft`;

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
  const view = replyDraftViewSchema.safeParse(body?.data);
  return view.success
    ? actionSuccess(view.data)
    : actionFailure("The draft was not saved.", undefined, 502);
}

export async function saveReplyDraft(
  enquiryId: string,
  body: string,
): Promise<ActionResult<ReplyDraftView>> {
  const res = await fetch(draftUrl(enquiryId), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
    cache: "no-store",
  });
  return viewOf(res);
}

export async function readReplyDraft(enquiryId: string): Promise<ActionResult<ReplyDraftView>> {
  return viewOf(await fetch(draftUrl(enquiryId), { cache: "no-store" }));
}
