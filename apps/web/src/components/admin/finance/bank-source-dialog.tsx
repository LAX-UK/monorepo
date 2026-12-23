"use client";

import {
  type BankRefundActions,
  type BankRefundPayment,
  useDialogKey,
} from "@/components/admin/finance/bank-refund-actions";
import {
  BANK_REFUND_COPY,
  BANK_SOURCE_COPY,
  destinationLabel,
} from "@/lib/admin/finance/bank-refunds.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import { ConfirmActionDialog, Field, KeyValueList, Notice, TextInput } from "@auction/staff-ui";
import type { EligibleBankRefundDto } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Records, or corrects, where a bank payment's money came from. The number is typed here once, sent
 * to the API and dropped from the page; what is shown afterwards is the sort code and the last four
 * digits, and who recorded it. A correction asks for a reason and keeps the earlier record.
 */
export function BankSourceDialog({
  payment,
  onOpenChange,
  actions,
}: {
  payment: BankRefundPayment | null;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
}) {
  const open = payment !== null;
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(open);
  const [onRecord, setOnRecord] = useState<EligibleBankRefundDto | null>(null);
  const [reading, setReading] = useState(true);
  const [sortCode, setSortCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const paymentId = payment?.id ?? null;

  // Whether an account is already on record decides between recording and correcting.
  useEffect(() => {
    setSortCode("");
    setAccountNumber("");
    setFailure(null);
    setOnRecord(null);
    setReading(true);
    if (paymentId === null) return;
    let current = true;
    void actions.lookUp(paymentId).then((result) => {
      if (!current) return;
      setOnRecord(result.ok && result.data ? result.data : null);
      setReading(false);
    });
    return () => {
      current = false;
    };
  }, [paymentId, actions]);

  const onRecordAccount = onRecord?.destination ?? null;
  const correcting = !reading && onRecordAccount !== null;
  const valid =
    /^\d{2}-?\d{2}-?\d{2}$/.test(sortCode.trim()) && /^\d{8}$/.test(accountNumber.trim());

  const confirm = ({ reason }: { reason: string }) => {
    if (!payment) return;
    if (!valid) {
      setFailure(BANK_SOURCE_COPY.invalid);
      return;
    }
    setFailure(null);
    const input = {
      paymentId: payment.id,
      sortCode: sortCode.trim(),
      accountNumber: accountNumber.trim(),
      idempotencyKey: key.current,
    };
    startTransition(async () => {
      const result = correcting
        ? await actions.correctSource({ ...input, reason })
        : await actions.recordSource(input);
      if (result.ok) {
        // Dropped at once: the number is not kept on the page after it was sent.
        setAccountNumber("");
        onOpenChange(false);
        notify.success(
          correcting
            ? BANK_SOURCE_COPY.correctedSuccess
            : result.data?.result === "unchanged"
              ? BANK_SOURCE_COPY.unchangedSuccess
              : BANK_SOURCE_COPY.recordedSuccess,
        );
        router.refresh();
        return;
      }
      if (
        stepUp.handle(result, correcting ? "correct a sending account" : "record a sending account")
      ) {
        setAccountNumber("");
        onOpenChange(false);
        return;
      }
      setFailure(result.error);
    });
  };

  return (
    <>
      <ConfirmActionDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !busy) onOpenChange(false);
        }}
        title={correcting ? BANK_SOURCE_COPY.correctTitle : BANK_SOURCE_COPY.recordTitle}
        description={
          correcting ? BANK_SOURCE_COPY.correctDescription : BANK_SOURCE_COPY.recordDescription
        }
        confirmLabel={correcting ? BANK_SOURCE_COPY.correctLabel : BANK_SOURCE_COPY.recordLabel}
        loading={busy}
        confirmDisabled={reading || !valid}
        onConfirm={confirm}
        {...(correcting
          ? {
              reason: {
                label: BANK_SOURCE_COPY.reasonLabel,
                description: BANK_SOURCE_COPY.reasonHelp,
                minLength: 10,
                maxLength: 1000,
              },
            }
          : {})}
      >
        {payment ? <p className="text-staff-sm text-staff-muted">{payment.title}</p> : null}
        {correcting && onRecordAccount ? (
          <div className="rounded-staff-lg border border-staff-line px-3 py-1">
            <KeyValueList
              items={[
                { label: BANK_SOURCE_COPY.onRecordLabel, value: destinationLabel(onRecordAccount) },
                ...(onRecord?.sourceRecordedBy
                  ? [
                      {
                        label: BANK_REFUND_COPY.recordedByLabel,
                        value: onRecord.sourceRecordedBy.name,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        ) : null}
        <Field label={BANK_SOURCE_COPY.sortCodeLabel} description={BANK_SOURCE_COPY.sortCodeHelp}>
          <TextInput
            value={sortCode}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setSortCode(event.target.value)}
          />
        </Field>
        <Field
          label={BANK_SOURCE_COPY.accountNumberLabel}
          description={BANK_SOURCE_COPY.accountNumberHelp}
        >
          <TextInput
            value={accountNumber}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, ""))}
          />
        </Field>
        {failure ? (
          <Notice tone="danger" alert title={BANK_SOURCE_COPY.failureTitle}>
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );
}
