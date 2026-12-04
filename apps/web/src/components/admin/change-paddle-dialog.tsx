"use client";

import { adminChangePaddleResultAction } from "@/lib/actions/admin";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { registrationBidderLabel } from "@/lib/data/view-models/sale-registrations-tab.vm";
import {
  paddleTakenMessage,
  saleroomCheckInErrorMessage,
} from "@/lib/saleroom/check-in-error-messages";
import { notify } from "@/lib/ui/notify";
import {
  Field,
  Notice,
  SegmentedControl,
  StaffButton,
  StaffDialog,
  TextInput,
} from "@auction/staff-ui";
import { PADDLE_NUMBER_RANGE_MESSAGE, paddleNumberSchema } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

type Props = {
  saleId: string;
  row: AdminSaleRegistrationRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type Mode = "auto" | "manual";

const MODES = [
  { value: "auto", label: "Next free number" },
  { value: "manual", label: "Choose a number" },
] as const;

/** The number staff typed, or null when it is not a whole number in the paddle range. */
function parsePaddle(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = paddleNumberSchema.safeParse(trimmed);
  return parsed.success ? parsed.data : null;
}

/**
 * Gives an approved bidder a different paddle, the next free one or a number chosen at the desk.
 * It never changes whether they have arrived. A bidder with no paddle yet is given one. The number
 * given up is not used again in the sale.
 */
export function ChangePaddleDialog({ saleId, row, open, onOpenChange }: Props) {
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<Mode>("auto");
  const [paddleNumber, setPaddleNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [busy, startTransition] = useTransition();

  const kycApproved = row.kycStatus === "approved";
  const bidder = registrationBidderLabel(row);
  const holdsPaddle = row.paddleNumber != null;
  const title = holdsPaddle ? "Change paddle" : "Assign paddle";

  const close = () => {
    onOpenChange(false);
    setMode("auto");
    setPaddleNumber("");
    setError(null);
    setFailure(null);
    setAttempted(false);
  };

  const validate = (nextMode: Mode, text: string) =>
    nextMode === "manual" && parsePaddle(text) == null ? PADDLE_NUMBER_RANGE_MESSAGE : null;

  const submit = () => {
    const found = validate(mode, paddleNumber);
    setError(found);
    setAttempted(true);
    if (found) return;
    setFailure(null);
    const chosen = mode === "manual" ? parsePaddle(paddleNumber) : null;
    startTransition(async () => {
      const result = await adminChangePaddleResultAction({
        saleId,
        registrationId: row.id,
        ...(chosen != null ? { paddleNumber: chosen } : {}),
      });
      if (!result.ok || result.data == null) {
        if (result.ok) {
          setFailure("Unexpected response from the server.");
        } else if (result.errorCode === "paddle_taken" && chosen != null) {
          // One field in the form: the refusal belongs under it, not in a banner.
          setError(paddleTakenMessage(chosen));
        } else {
          setFailure(saleroomCheckInErrorMessage(result.errorCode, result.error));
        }
        return;
      }
      notify.success(`Paddle ${result.data.paddleNumber} assigned`, { description: bidder });
      close();
      router.refresh();
    });
  };

  return (
    <StaffDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) close();
      }}
      title={title}
      description={
        holdsPaddle
          ? `Paddle ${row.paddleNumber} will not be used again in this sale.`
          : `Give ${bidder} a paddle for this sale.`
      }
      initialFocusRef={cancelRef}
      footer={
        <>
          <StaffButton ref={cancelRef} variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </StaffButton>
          <StaffButton
            variant="primary"
            loading={busy}
            {...(kycApproved ? {} : { disabledReason: "Identity check must be complete first" })}
            onClick={submit}
          >
            {title}
          </StaffButton>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {failure ? (
          <Notice tone="danger" alert title="That did not go through">
            {failure}
          </Notice>
        ) : null}
        {kycApproved ? null : (
          <Notice tone="warning" title="Identity check not complete">
            A paddle can be changed once the bidder has passed their identity check.
          </Notice>
        )}
        <SegmentedControl<Mode>
          label="How to choose the paddle"
          value={mode}
          onValueChange={(next) => {
            setMode(next);
            setFailure(null);
            if (attempted) setError(validate(next, paddleNumber));
            else setError(null);
          }}
          options={MODES}
        />
        {mode === "auto" ? (
          <p className="text-staff-sm text-staff-muted">
            The lowest number never used in this sale, from 100 upwards, is given automatically.
          </p>
        ) : (
          <Field
            label="Paddle number"
            description="A whole number from 100 to 99999 that no one else has held in this sale."
            error={error}
            disabled={busy}
          >
            <TextInput
              inputMode="numeric"
              autoComplete="off"
              value={paddleNumber}
              onChange={(event) => {
                setPaddleNumber(event.target.value);
                if (attempted) setError(validate(mode, event.target.value));
              }}
            />
          </Field>
        )}
      </form>
    </StaffDialog>
  );
}
