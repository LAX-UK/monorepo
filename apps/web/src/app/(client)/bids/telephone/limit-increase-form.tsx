"use client";

import { decimalToPence, validateLimitIncrease } from "@/lib/telephone/limit-increase-input";
import { Button } from "@auction/ui/lax/button";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { useRef, useState } from "react";

const FIELD_ID = "limit-increase-amount";

type Props = {
  /** The authorised maximum in place, as the API sends it ("10000.00"). */
  currentMax: string | null;
  /** How that maximum reads on the page ("£10,000.00"). */
  currentMaxLabel: string;
  pending: boolean;
  /** Sends the checked amount, in whole pence; resolves true when the request was taken. */
  onRequest: (pence: number) => Promise<boolean>;
};

/**
 * "Request limit increase": one amount, so its error shows only under the field, with no summary.
 * Enter submits it, and a failed check returns focus to the field and announces the error there.
 */
export function LimitIncreaseForm({ currentMax, currentMaxLabel, pending, onRequest }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  // One field, so the error shows under it only: `summaryOf` hands the summary nothing.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const currentPence = decimalToPence(currentMax);
    const checked = validateLimitIncrease(
      amount,
      currentPence === null ? null : { pence: currentPence, label: currentMaxLabel },
    );
    if (!checked.ok) {
      setError(checked.error);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    if (await onRequest(checked.pence)) setAmount("");
  };

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="rounded-xl border border-lax-line bg-lax-surface p-6 space-y-3"
    >
      <h2 className="font-headline text-base font-semibold text-lax-fg">Request limit increase</h2>
      <ErrorSummary errors={summaryOf(error ? [{ fieldId: FIELD_ID, message: error }] : [])} />
      <div className="flex flex-col items-start gap-3">
        <Field
          label="New authorised maximum"
          id={FIELD_ID}
          error={error}
          announce
          className="w-full sm:w-64"
        >
          <TextInput
            ref={inputRef}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setError(null);
            }}
            placeholder="e.g. 10000"
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Submitting…" : "Request increase"}
        </Button>
      </div>
    </form>
  );
}
