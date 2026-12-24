"use server";

import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { type ReplyDraftView, replyDraftViewSchema } from "@/lib/data/http/admin-enquiries.schema";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readDataEnvelope, readJsonBody } from "@/lib/data/http/envelope";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { ENQUIRY_REPLY_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { adminEnquiryReplyDraftSchema } from "@auction/validators";
import { z } from "zod";

const idSchema = z.string().uuid();

async function codeOf(res: Response): Promise<string | undefined> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : undefined;
}

/**
 * Saves the reply the person is writing, as they type. The answer says who else is writing, so a
 * save doubles as a check-in. The text is not echoed back and nothing is revalidated: the page
 * does not change when a draft does.
 */
export async function saveReplyDraftAction(
  enquiryId: string,
  body: string,
): Promise<ActionResult<ReplyDraftView>> {
  return instrumentServerAction("saveReplyDraftAction", async () => {
    const denied = await denyUnlessAdminCapability(ENQUIRY_REPLY_ACCESS);
    if (denied) return denied;
    const id = idSchema.safeParse(enquiryId);
    const draft = adminEnquiryReplyDraftSchema.safeParse({ body });
    if (!id.success || !draft.success) return actionFailure("Check the draft.", undefined, 400);
    const res = await authedServerFetch(`/admin/enquiries/${id.data}/reply-draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft.data),
    }).catch(() => null);
    if (!res) return actionFailure("The Bid API didn't answer.", undefined, 503);
    if (!res.ok) {
      return actionFailure("The draft was not saved.", undefined, res.status, await codeOf(res));
    }
    return actionSuccess(
      readDataEnvelope(
        await readJsonBody(res),
        replyDraftViewSchema,
        "PUT /admin/enquiries/:id/reply-draft",
      ),
    );
  });
}

/** The person's draft and who else is writing, to keep the "is writing a reply" line current. */
export async function readReplyDraftAction(
  enquiryId: string,
): Promise<ActionResult<ReplyDraftView>> {
  return instrumentServerAction("readReplyDraftAction", async () => {
    const denied = await denyUnlessAdminCapability(ENQUIRY_REPLY_ACCESS);
    if (denied) return denied;
    const id = idSchema.safeParse(enquiryId);
    if (!id.success) return actionFailure("Check the enquiry.", undefined, 400);
    const res = await authedServerFetch(`/admin/enquiries/${id.data}/reply-draft`).catch(
      () => null,
    );
    if (!res) return actionFailure("The Bid API didn't answer.", undefined, 503);
    if (!res.ok) {
      return actionFailure(
        "The draft could not be read.",
        undefined,
        res.status,
        await codeOf(res),
      );
    }
    return actionSuccess(
      readDataEnvelope(
        await readJsonBody(res),
        replyDraftViewSchema,
        "GET /admin/enquiries/:id/reply-draft",
      ),
    );
  });
}
