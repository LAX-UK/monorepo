"use client";

import { adminChangePaddleResultAction } from "@/lib/actions/admin";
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
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { PADDLE_NUMBER_RANGE_MESSAGE, paddleNumberSchema } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

/** Who the paddle belongs to, whichever screen asks: just what the dialog shows and sends. */
export type PaddleChangeTarget = {
  registrationId: string;
  /** The name staff know the bidder by. */
  bidder: string;
  /** The paddle they hold now; null when they have none yet. */
  paddleNumber: number | null;
};

type Props = {
  saleId: string;
  target: PaddleChangeTarget;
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
export function ChangePaddleDialog({ saleId, target, open, onOpenChange }: Props) {
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<Mode>("auto");
  const [paddleNumber, setPaddleNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [busy, startTransition] = useTransition();
  // A refusal from the server arrives while the field is still disabled (`busy`), where focus
  // cannot land; it is carried here and acted on once the transition has ended.
  const [refocus, setRefocus] = useState(false);
  const fieldId = useId();
  // One field can fail (the number, when chosen by hand): its message sits under it and a failed
  // submit moves focus there. This form has no summary; the hook would add one if a second field
  // ever joined.
  const { fail, announce } = useFormErrors({
    fieldCount: mode === "manual" ? 1 : 0,
    singleFieldId: fieldId,
  });

  useEffect(() => {
    if (!refocus || busy) return;
    setRefocus(false);
    fail();
  }, [refocus, busy, fail]);

  const { bidder } = target;
  const holdsPaddle = target.paddleNumber != null;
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
    if (found) {
      fail();
      return;
    }
    setFailure(null);
    const chosen = mode === "manual" ? parsePaddle(paddleNumber) : null;
    startTransition(async () => {
      const result = await adminChangePaddleResultAction({
        saleId,
        registrationId: target.registrationId,
        ...(chosen != null ? { paddleNumber: chosen } : {}),
      });
      if (!result.ok || result.data == null) {
        if (result.ok) {
          setFailure("Unexpected response from the server.");
        } else if (result.errorCode === "paddle_taken" && chosen != null) {
          // One field in the form: the refusal belongs under it, not in a banner.
          setError(paddleTakenMessage(chosen));
          setRefocus(true);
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
          ? `Paddle ${target.paddleNumber} will not be used again in this sale.`
          : `Give ${bidder} a paddle for this sale.`
      }
      initialFocusRef={cancelRef}
      footer={
        <>
          <StaffButton ref={cancelRef} variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </StaffButton>
          <StaffButton variant="primary" loading={busy} onClick={submit}>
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
            id={fieldId}
            label="Paddle number"
            description="A whole number from 100 to 99999 that has not been used in this sale."
            error={error}
            announce={announce}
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
