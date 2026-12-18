"use server";

import { ENQUIRIES_PATH } from "@/lib/admin/enquiries/enquiries.vm";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readDataEnvelope, readJsonBody } from "@/lib/data/http/envelope";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { ENQUIRY_REPLY_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { adminEnquiryReplySchema } from "@auction/validators";
import { revalidatePath } from "next/cache";
import { z } from "zod";

/** What the API answers once a reply is queued (or was queued by an earlier try). */
const queuedSchema = z.object({
  messageId: z.string(),
  outboxId: z.string().nullable(),
  status: z.string(),
  replayed: z.boolean(),
});
export type QueuedReply = z.infer<typeof queuedSchema>;

const idSchema = z.string().uuid();

/** The API's refusal: its code, and for a changed thread the newest message now on it. */
async function refusalOf(
  res: Response,
): Promise<{ code?: string; newestMessageId?: string | null }> {
  const body = (await res.json().catch(() => null)) as {
    error?: unknown;
    newestMessageId?: unknown;
  } | null;
  return {
    ...(typeof body?.error === "string" ? { code: body.error } : {}),
    ...(typeof body?.newestMessageId === "string" || body?.newestMessageId === null
      ? { newestMessageId: body.newestMessageId }
      : {}),
  };
}

/** A failure that carries what the page needs to decide what to say: status, code, newest message. */
async function failureOf(res: Response, fallback: string): Promise<ActionResult<never>> {
  const { code, newestMessageId } = await refusalOf(res);
  return actionFailure(
    fallback,
    undefined,
    res.status,
    code,
    newestMessageId !== undefined ? { newestMessageId } : undefined,
  );
}

/**
 * Sends one reply to the sender of an enquiry. The text, the id of this send (made once in the
 * browser, so a retry queues one email) and the newest message the person saw are all the API
 * reads; the recipient and every header are the server's. Words for each failure are the page's:
 * this returns the status and the API's code, and never the text back.
 */
export async function sendEnquiryReplyAction(
  enquiryId: string,
  input: unknown,
): Promise<ActionResult<QueuedReply>> {
  return instrumentServerAction("sendEnquiryReplyAction", async () => {
    const denied = await denyUnlessAdminCapability(ENQUIRY_REPLY_ACCESS);
    if (denied) return denied;
    const id = idSchema.safeParse(enquiryId);
    const reply = adminEnquiryReplySchema.safeParse(input);
    if (!id.success || !reply.success) {
      return actionFailure(reply.error?.issues[0]?.message ?? "Check the reply.", undefined, 400);
    }
    const res = await authedServerFetch(`/admin/enquiries/${id.data}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reply.data),
    }).catch(() => null);
    if (!res) return actionFailure("The Bid API didn't answer.", undefined, 503);
    if (!res.ok) return failureOf(res, "The reply was not sent.");
    const queued = readDataEnvelope(
      await readJsonBody(res),
      queuedSchema,
      "POST /admin/enquiries/:id/replies",
    );
    // The record, the list and its counts all move with the status.
    revalidatePath(ENQUIRIES_PATH, "layout");
    return actionSuccess(queued);
  });
}

/** Sends a reply again whose email is "Not sent". No body: the API sends what it already holds. */
export async function retryEnquiryReplyAction(
  enquiryId: string,
  messageId: string,
): Promise<ActionResult<QueuedReply>> {
  return instrumentServerAction("retryEnquiryReplyAction", async () => {
    const denied = await denyUnlessAdminCapability(ENQUIRY_REPLY_ACCESS);
    if (denied) return denied;
    const id = idSchema.safeParse(enquiryId);
    const message = idSchema.safeParse(messageId);
    if (!id.success || !message.success) return actionFailure("Check the reply.", undefined, 400);
    const res = await authedServerFetch(
      `/admin/enquiries/${id.data}/replies/${message.data}/retry`,
      { method: "POST" },
    ).catch(() => null);
    if (!res) return actionFailure("The Bid API didn't answer.", undefined, 503);
    if (!res.ok) return failureOf(res, "The reply was not sent.");
    return actionSuccess(
      readDataEnvelope(
        await readJsonBody(res),
        queuedSchema,
        "POST /admin/enquiries/:id/replies/:messageId/retry",
      ),
    );
  });
}
