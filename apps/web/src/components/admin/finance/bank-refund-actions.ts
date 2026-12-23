"use client";

import {
  type ApproveBankRefundInput,
  type CorrectBankSourceInput,
  type RecordBankRefundInput,
  type RecordBankSourceInput,
  type RequestBankRefundInput,
  type WithdrawBankRefundInput,
  approveBankRefundResultAction,
  correctBankSourceResultAction,
  lookUpBankRefundResultAction,
  recordBankRefundResultAction,
  recordBankSourceResultAction,
  requestBankRefundResultAction,
  withdrawBankRefundResultAction,
} from "@/lib/actions/admin/admin-bank-refunds";
import type { ActionResult } from "@/lib/forms/form-result";
import type {
  BankSourceRecordedDto,
  DirectBankRefundDto,
  EligibleBankRefundDto,
} from "@auction/validators";
import { useEffect, useRef } from "react";

/** The server actions; the fixture page passes stand-ins so nothing reaches the API. */
export type BankRefundActions = {
  lookUp: (paymentId: string) => Promise<ActionResult<EligibleBankRefundDto>>;
  request: (input: RequestBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  approve: (input: ApproveBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  record: (input: RecordBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  withdraw: (input: WithdrawBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  recordSource: (input: RecordBankSourceInput) => Promise<ActionResult<BankSourceRecordedDto>>;
  correctSource: (input: CorrectBankSourceInput) => Promise<ActionResult<BankSourceRecordedDto>>;
};

export const REAL_BANK_REFUND_ACTIONS: BankRefundActions = {
  lookUp: lookUpBankRefundResultAction,
  request: requestBankRefundResultAction,
  approve: approveBankRefundResultAction,
  record: recordBankRefundResultAction,
  withdraw: withdrawBankRefundResultAction,
  recordSource: recordBankSourceResultAction,
  correctSource: correctBankSourceResultAction,
};

/** The payment a request starts from, as the payment page names it. */
export type BankRefundPayment = { id: string; title: string };

/** One Idempotency-Key per time a dialog opens, so a double submit repeats one request. */
export function useDialogKey(open: boolean) {
  const key = useRef("");
  useEffect(() => {
    if (open) key.current = crypto.randomUUID();
  }, [open]);
  return key;
}
