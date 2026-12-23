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
  type BankSourceRecordedDto,
  type DirectBankRefundDto,
  type EligibleBankRefundDto,
  approveDirectBankRefundBodySchema,
  bankRefundPaymentIdParamSchema,
  bankSourceRecordedSchema,
  correctBankSourceBodySchema,
  directBankRefundIdParamSchema,
  directBankRefundSchema,
  eligibleBankRefundSchema,
  recordBankSourceBodySchema,
  recordDirectBankRefundBodySchema,
  requestDirectBankRefundBodySchema,
  withdrawDirectBankRefundBodySchema,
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

export type WithdrawBankRefundInput = {
  refundId: string;
  reason: string;
  idempotencyKey: string;
};

/**
 * The account is typed here and nowhere else, sent to the API once and never returned or kept: the
 * answer carries the sort code and last four digits only.
 */
export type RecordBankSourceInput = {
  paymentId: string;
  sortCode: string;
  accountNumber: string;
  idempotencyKey: string;
};
export type CorrectBankSourceInput = RecordBankSourceInput & { reason: string };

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

/** Takes a mistaken request back, with a reason; its credit note can then be asked for again. */
export async function withdrawBankRefundResultAction(
  input: WithdrawBankRefundInput,
): Promise<ActionResult<DirectBankRefundDto>> {
  return instrumentServerAction("withdrawBankRefundResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const id = directBankRefundIdParamSchema.safeParse({ refundId: input.refundId });
    if (!id.success) return actionFailure("That bank refund could not be found.");
    const body = withdrawDirectBankRefundBodySchema.safeParse({ reason: input.reason });
    if (!body.success) return actionFailure(firstZodErrorMessage(body.error));
    return send(
      `${BANK_REFUNDS}/${encodeURIComponent(id.data.refundId)}/withdraw`,
      body.data,
      input.idempotencyKey,
      "POST /admin/finance/bank-refunds/:refundId/withdraw",
    );
  });
}

async function sendSource(
  paymentId: string,
  suffix: "" | "/correction",
  method: "PUT" | "POST",
  body: unknown,
  idempotencyKey: string,
): Promise<ActionResult<BankSourceRecordedDto>> {
  const path = `/admin/payments/${encodeURIComponent(paymentId)}/bank-source${suffix}`;
  const res = await authedServerFetch(path, {
    method,
    headers: { "Content-Type": "application/json", ...idempotencyHeader(idempotencyKey) },
    body: JSON.stringify(body),
  });
  if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
  if (!res.ok) {
    const refusal = await refusalOf(res);
    return actionFailure(refusal.message, undefined, res.status, refusal.code);
  }
  const recorded = readDataEnvelope(
    await readJsonBody(res),
    bankSourceRecordedSchema,
    `${method} /admin/payments/:paymentId/bank-source${suffix}`,
  );
  revalidatePath("/admin/payments");
  revalidatePath(BANK_REFUNDS);
  return actionSuccess(recorded);
}

/** Records where a bank payment's money came from (the only place an account number is typed). */
export async function recordBankSourceResultAction(
  input: RecordBankSourceInput,
): Promise<ActionResult<BankSourceRecordedDto>> {
  return instrumentServerAction("recordBankSourceResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const id = bankRefundPaymentIdParamSchema.safeParse({ paymentId: input.paymentId });
    if (!id.success) return actionFailure("That payment could not be found.");
    const body = recordBankSourceBodySchema.safeParse({
      sortCode: input.sortCode,
      accountNumber: input.accountNumber,
    });
    if (!body.success) {
      return actionFailure("Enter a six-digit sort code and an eight-digit account number.");
    }
    return sendSource(id.data.paymentId, "", "PUT", body.data, input.idempotencyKey);
  });
}

/** The reviewed correction of an account already on record: a reason, and the old record is kept. */
export async function correctBankSourceResultAction(
  input: CorrectBankSourceInput,
): Promise<ActionResult<BankSourceRecordedDto>> {
  return instrumentServerAction("correctBankSourceResultAction", async () => {
    const denied = await denyUnlessAdminCapability(DIRECT_BANK_REFUND_ACCESS);
    if (denied) return denied;
    const id = bankRefundPaymentIdParamSchema.safeParse({ paymentId: input.paymentId });
    if (!id.success) return actionFailure("That payment could not be found.");
    const body = correctBankSourceBodySchema.safeParse({
      sortCode: input.sortCode,
      accountNumber: input.accountNumber,
      reason: input.reason,
    });
    if (!body.success) {
      return actionFailure(
        "Enter a six-digit sort code, an eight-digit account number and a reason.",
      );
    }
    return sendSource(id.data.paymentId, "/correction", "POST", body.data, input.idempotencyKey);
  });
}
