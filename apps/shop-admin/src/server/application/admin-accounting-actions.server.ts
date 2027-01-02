"use server";

import type {
  AccountingBookTodayResult,
  AccountingReleaseResult,
  AccountingTryAgainResult,
} from "@auction/types";
import type { AdminMutationResult } from "./admin-mutation-result";
import { forwardAdminJsonMutation } from "./forward-admin-mutation";

/*
 * LAX Admin's Accounting actions: try a refused document again (or on today's date), or release a
 * parked one. shop-api
 * checks `accounting.write`, the recent sign-in, the document's state and that it belongs to
 * London Art Exchange (another company's document is a 404) again.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notFound = {
  ok: false,
  kind: "failed",
  message: "That document could not be found.",
} as const satisfies AdminMutationResult<never>;

export async function tryAgainAccountingDocument(input: {
  documentId: string;
  idempotencyKey?: string | undefined;
}): Promise<AdminMutationResult<AccountingTryAgainResult>> {
  if (!UUID.test(input.documentId)) return notFound;
  return forwardAdminJsonMutation<AccountingTryAgainResult>({
    bffPath: `finance/accounting/${input.documentId}/try-again`,
    method: "POST",
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function releaseAccountingDocument(input: {
  documentId: string;
  idempotencyKey?: string | undefined;
}): Promise<AdminMutationResult<AccountingReleaseResult>> {
  if (!UUID.test(input.documentId)) return notFound;
  return forwardAdminJsonMutation<AccountingReleaseResult>({
    bffPath: `finance/accounting/${input.documentId}/release`,
    method: "POST",
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}

export async function bookTodayAccountingDocument(input: {
  documentId: string;
  date: string;
  idempotencyKey?: string | undefined;
}): Promise<AdminMutationResult<AccountingBookTodayResult>> {
  if (!UUID.test(input.documentId)) return notFound;
  return forwardAdminJsonMutation<AccountingBookTodayResult>({
    bffPath: `finance/accounting/${input.documentId}/book-today`,
    method: "POST",
    jsonBody: { date: input.date },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  });
}
