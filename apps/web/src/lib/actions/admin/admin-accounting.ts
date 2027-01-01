"use server";

import { ACCOUNTING_PATH } from "@/lib/admin/finance/accounting-queue.vm";
import { normalizeFinanceApiError } from "@/lib/admin/finance/finance-action-errors";
import { idempotencyHeader } from "@/lib/admin/finance/idempotency-key";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { isStaffStepUpResponse } from "@/lib/auth/step-up/staff-step-up.server";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import {
  accountingBookTodayResultSchema,
  accountingReleaseResultSchema,
  accountingTryAgainResultSchema,
} from "@/lib/data/http/admin-accounting.schema";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readDataEnvelope, readJsonBody } from "@/lib/data/http/envelope";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { ACCOUNTING_QUEUE_WRITE_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import type {
  AccountingBookTodayResult,
  AccountingReleaseResult,
  AccountingTryAgainResult,
} from "@auction/types";
import {
  adminAccountingBookTodaySchema,
  adminAccountingDocumentIdParamSchema,
} from "@auction/validators";
import { revalidatePath } from "next/cache";

export type TryAgainAccountingInput = { documentId: string; idempotencyKey?: string };

/**
 * Sends a refused accounting document again: the same document under the same LAX reference.
 * The API checks the permission, the document's state and that the sign-in is recent, and
 * records who asked.
 */
export async function tryAgainAccountingDocumentAction(
  input: TryAgainAccountingInput,
): Promise<ActionResult<AccountingTryAgainResult>> {
  return instrumentServerAction("tryAgainAccountingDocumentAction", async () => {
    const denied = await denyUnlessAdminCapability(ACCOUNTING_QUEUE_WRITE_ACCESS);
    if (denied) return denied;
    const parsed = adminAccountingDocumentIdParamSchema.safeParse({ id: input.documentId });
    if (!parsed.success) return actionFailure("That document could not be found.");
    const res = await authedServerFetch(
      `/admin/finance/accounting/${encodeURIComponent(parsed.data.id)}/try-again`,
      { method: "POST", headers: idempotencyHeader(input.idempotencyKey) },
    );
    if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
    if (res.ok) {
      revalidatePath(ACCOUNTING_PATH);
      return actionSuccess(
        readDataEnvelope(
          await readJsonBody(res),
          accountingTryAgainResultSchema,
          "POST /admin/finance/accounting/:id/try-again",
        ),
      );
    }
    const fallback = "The document was not sent again.";
    const message = (await normalizeFinanceApiError(res, fallback)) ?? fallback;
    return actionFailure(message.replace(/ \(\d{3}\)$/, ""), undefined, res.status);
  });
}

/**
 * Releases a parked accounting document once its reason is settled: the API checks it against the
 * stored rows (a delivery invoice is rebuilt with the accountant's booking), queues the same
 * document under the same LAX reference, and records who asked. If the reason is not settled it
 * says why and nothing changes.
 */
export async function releaseAccountingDocumentAction(
  input: TryAgainAccountingInput,
): Promise<ActionResult<AccountingReleaseResult>> {
  return instrumentServerAction("releaseAccountingDocumentAction", async () => {
    const denied = await denyUnlessAdminCapability(ACCOUNTING_QUEUE_WRITE_ACCESS);
    if (denied) return denied;
    const parsed = adminAccountingDocumentIdParamSchema.safeParse({ id: input.documentId });
    if (!parsed.success) return actionFailure("That document could not be found.");
    const res = await authedServerFetch(
      `/admin/finance/accounting/${encodeURIComponent(parsed.data.id)}/release`,
      { method: "POST", headers: idempotencyHeader(input.idempotencyKey) },
    );
    if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
    if (res.ok) {
      revalidatePath(ACCOUNTING_PATH);
      return actionSuccess(
        readDataEnvelope(
          await readJsonBody(res),
          accountingReleaseResultSchema,
          "POST /admin/finance/accounting/:id/release",
        ),
      );
    }
    const fallback = "The document was not released.";
    const message = (await normalizeFinanceApiError(res, fallback)) ?? fallback;
    return actionFailure(message.replace(/ \(\d{3}\)$/, ""), undefined, res.status);
  });
}

/**
 * Books a document refused for a locked period on today's date: the same document under the same
 * LAX reference. `date` is the day the person confirmed; the API refuses another one, checks the
 * permission and that the sign-in is recent, and records who asked and both days.
 */
export async function bookTodayAccountingDocumentAction(
  input: TryAgainAccountingInput & { date: string },
): Promise<ActionResult<AccountingBookTodayResult>> {
  return instrumentServerAction("bookTodayAccountingDocumentAction", async () => {
    const denied = await denyUnlessAdminCapability(ACCOUNTING_QUEUE_WRITE_ACCESS);
    if (denied) return denied;
    const parsed = adminAccountingDocumentIdParamSchema.safeParse({ id: input.documentId });
    const body = adminAccountingBookTodaySchema.safeParse({ date: input.date });
    if (!parsed.success || !body.success) return actionFailure("That document could not be found.");
    const res = await authedServerFetch(
      `/admin/finance/accounting/${encodeURIComponent(parsed.data.id)}/book-today`,
      {
        method: "POST",
        headers: { ...idempotencyHeader(input.idempotencyKey), "content-type": "application/json" },
        body: JSON.stringify(body.data),
      },
    );
    if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
    if (res.ok) {
      revalidatePath(ACCOUNTING_PATH);
      return actionSuccess(
        readDataEnvelope(
          await readJsonBody(res),
          accountingBookTodayResultSchema,
          "POST /admin/finance/accounting/:id/book-today",
        ),
      );
    }
    const fallback = "The document was not booked on today's date.";
    const message = (await normalizeFinanceApiError(res, fallback)) ?? fallback;
    return actionFailure(message.replace(/ \(\d{3}\)$/, ""), undefined, res.status);
  });
}
