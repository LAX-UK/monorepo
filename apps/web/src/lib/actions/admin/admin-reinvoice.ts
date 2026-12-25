"use server";

import { idempotencyHeader } from "@/lib/admin/finance/idempotency-key";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { isStaffStepUpResponse } from "@/lib/auth/step-up/staff-step-up.server";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readDataEnvelope, readJsonBody } from "@/lib/data/http/envelope";
import {
  type ActionResult,
  actionFailure,
  actionSuccess,
  firstZodErrorMessage,
} from "@/lib/forms/form-result";
import { REINVOICE_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import {
  type ReinvoiceResult,
  invoiceIdParamSchema,
  reinvoiceBodySchema,
  reinvoiceResultSchema,
} from "@auction/validators";
import { revalidatePath } from "next/cache";

export type ReinvoiceInput = {
  lotId: string;
  invoiceId: string;
  reason: string;
  /** One key per confirmation, so a double submit of the same dialog raises one invoice. */
  idempotencyKey: string;
};

/** What the API said when it refused: its own words, never a status code. */
async function refusalOf(res: Response): Promise<{ message: string; code: string | undefined }> {
  const fallback = "The new invoice was not raised. Nothing was changed.";
  try {
    const body = (await res.json()) as { error?: unknown; code?: unknown };
    return {
      message: typeof body.error === "string" && body.error ? body.error : fallback,
      code: typeof body.code === "string" ? body.code : undefined,
    };
  } catch {
    return { message: fallback, code: undefined };
  }
}

/**
 * Raises the one new invoice that follows a cancelled, credited invoice. The API checks finance
 * access, a recent sign-in and every rule (credited in full, not already followed, the lot still
 * free), keeps the reason in the audit trail, and answers a repeat of the same key with the first
 * answer.
 */
export async function adminReinvoiceResultAction(
  input: ReinvoiceInput,
): Promise<ActionResult<ReinvoiceResult>> {
  return instrumentServerAction("adminReinvoiceResultAction", async () => {
    const denied = await denyUnlessAdminCapability(REINVOICE_ACCESS);
    if (denied) return denied;
    const id = invoiceIdParamSchema.safeParse({ invoiceId: input.invoiceId });
    if (!id.success) return actionFailure("That invoice could not be found.");
    const body = reinvoiceBodySchema.safeParse({ reason: input.reason });
    if (!body.success) return actionFailure(firstZodErrorMessage(body.error));
    const res = await authedServerFetch(
      `/admin/invoices/${encodeURIComponent(id.data.invoiceId)}/reinvoice`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...idempotencyHeader(input.idempotencyKey) },
        body: JSON.stringify(body.data),
      },
    );
    if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
    if (!res.ok) {
      const refusal = await refusalOf(res);
      return actionFailure(refusal.message, undefined, res.status, refusal.code);
    }
    const result = readDataEnvelope(
      await readJsonBody(res),
      reinvoiceResultSchema,
      "POST /admin/invoices/:invoiceId/reinvoice",
    );
    revalidatePath(`/admin/lots/${input.lotId.trim()}`);
    revalidatePath("/admin/lots");
    revalidatePath("/admin/finance/accounting");
    return actionSuccess(result);
  });
}
