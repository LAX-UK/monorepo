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
import {
  DIRECT_BANK_REFUND_ACCESS,
  DIRECT_BANK_REFUND_READ_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import {
  type DirectBankRefundDto,
  type EligibleBankRefundDto,
  approveDirectBankRefundBodySchema,
  bankRefundPaymentIdParamSchema,
  directBankRefundIdParamSchema,
  directBankRefundSchema,
  eligibleBankRefundSchema,
  recordDirectBankRefundBodySchema,
  requestDirectBankRefundBodySchema,
} from "@auction/validators";
import { revalidatePath } from "next/cache";

const BANK_REFUNDS = "/admin/finance/bank-refunds";

/** What the API said when it refused: its own sentence and code, never a status code. */
async function refusalOf(res: Response): Promise<{ message: string; code: string | undefined }> {
  const fallback = "Nothing was changed.";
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

export type RequestBankRefundInput = {
  paymentId: string;
  creditNoteDocumentId: string;
  amountPence: number;
  reason: string;
  /** One key per dialog open, so a double submit asks for one refund. */
  idempotencyKey: string;
};

export type ApproveBankRefundInput = { refundId: string; idempotencyKey: string };
export type RecordBankRefundInput = {
  refundId: string;
  paidOn: string;
  idempotencyKey: string;
};

async function send(
  path: string,
  body: unknown,
  idempotencyKey: string,
  context: string,
): Promise<ActionResult<DirectBankRefundDto>> {
  const res = await authedServerFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...idempotencyHeader(idempotencyKey) },
    body: JSON.stringify(body),
  });
  if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
  if (!res.ok) {
    const refusal = await refusalOf(res);
    return actionFailure(refusal.message, undefined, res.status, refusal.code);
  }
  const refund = readDataEnvelope(await readJsonBody(res), directBankRefundSchema, context);
  revalidatePath(BANK_REFUNDS);
  revalidatePath("/admin/finance/accounting");
  return actionSuccess(refund);
}

/**
 * Asks for a bank refund. The body names the payment, the credit note, the amount and the reason
 * and nothing else: the account comes from the payment's sending account on record, so there is
 * no way to send money anywhere else.
 */
export async function requestBankRefundResultAction(
  input: RequestBankRefundInput,
): Promise<ActionResult<DirectBankRefundDto>> {
  return instrumentServerAction("requestBankRefundResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const body = requestDirectBankRefundBodySchema.safeParse({
      paymentId: input.paymentId,
      creditNoteDocumentId: input.creditNoteDocumentId,
      amountPence: input.amountPence,
      reason: input.reason,
    });
    if (!body.success) return actionFailure(firstZodErrorMessage(body.error));
    return send(BANK_REFUNDS, body.data, input.idempotencyKey, "POST /admin/finance/bank-refunds");
  });
}

/** The second person's approval. The API refuses the person who asked, in its own words. */
export async function approveBankRefundResultAction(
  input: ApproveBankRefundInput,
): Promise<ActionResult<DirectBankRefundDto>> {
  return instrumentServerAction("approveBankRefundResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const id = directBankRefundIdParamSchema.safeParse({ refundId: input.refundId });
    if (!id.success) return actionFailure("That bank refund could not be found.");
    const body = approveDirectBankRefundBodySchema.parse({});
    return send(
      `${BANK_REFUNDS}/${encodeURIComponent(id.data.refundId)}/approve`,
      body,
      input.idempotencyKey,
      "POST /admin/finance/bank-refunds/:refundId/approve",
    );
  });
}

/** Records, once the money has left the bank, the day it was paid; Books follows. */
export async function recordBankRefundResultAction(
  input: RecordBankRefundInput,
): Promise<ActionResult<DirectBankRefundDto>> {
  return instrumentServerAction("recordBankRefundResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const id = directBankRefundIdParamSchema.safeParse({ refundId: input.refundId });
    if (!id.success) return actionFailure("That bank refund could not be found.");
    const body = recordDirectBankRefundBodySchema.safeParse({ paidOn: input.paidOn });
    if (!body.success) return actionFailure(firstZodErrorMessage(body.error));
    return send(
      `${BANK_REFUNDS}/${encodeURIComponent(id.data.refundId)}/record`,
      body.data,
      input.idempotencyKey,
      "POST /admin/finance/bank-refunds/:refundId/record",
    );
  });
}

/** What the request form shows for a payment: its locked destination and refundable credit notes. */
export async function lookUpBankRefundResultAction(
  paymentId: string,
): Promise<ActionResult<EligibleBankRefundDto>> {
  return instrumentServerAction("lookUpBankRefundResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_READ_ACCESS);
    if (denied) return denied;
    const id = bankRefundPaymentIdParamSchema.safeParse({ paymentId: paymentId.trim() });
    if (!id.success) return actionFailure("Enter the payment's ID, as shown on the payment.");
    const res = await authedServerFetch(
      `${BANK_REFUNDS}/eligible?paymentId=${encodeURIComponent(id.data.paymentId)}`,
    );
    if (!res.ok) {
      const refusal = await refusalOf(res);
      return actionFailure(refusal.message, undefined, res.status, refusal.code);
    }
    return actionSuccess(
      readDataEnvelope(
        await readJsonBody(res),
        eligibleBankRefundSchema,
        "GET /admin/finance/bank-refunds/eligible",
      ),
    );
  });
}
