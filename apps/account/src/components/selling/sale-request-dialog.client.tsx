"use client";

import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { requestSaleChangeAction } from "@/server/application/selling-actions.server";
import {
  MIN_AVAILABLE_TO_SELL,
  SALE_REQUEST_NOTE_MAX,
  clampAvailableToSell,
  describeSaleRequestDraft,
} from "@/server/domain/selling/selling-editions.vm";
import { SELLING_ROUTES } from "@/server/domain/selling/selling-routes";
import {
  Button,
  Dialog,
  ErrorSummary,
  Field,
  TextArea,
  TextInput,
  useFormErrors,
} from "@auction/ui/lax";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

function StepIcon({ kind }: { kind: "minus" | "plus" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    >
      <path d={kind === "plus" ? "M4 10h12M10 4v12" : "M4 10h12"} />
    </svg>
  );
}

export type SaleRequestDialogProps = {
  artworkId: string;
  artworkTitle: string;
  /** Editions available to sell now; the stepper starts one above it. */
  current: number;
  /** The most that can be available: the prints the seller holds, less those sold or reserved. */
  max: number;
  triggerLabel: string;
  /** Opens the dialog on first render; used to show the dialog on its own. */
  defaultOpen?: boolean;
};

/**
 * Asks lax for a different number of editions available to sell, from the artwork's row. The
 * stepper sets the new total and says how it compares with now; an optional note goes to the
 * staff who answer. The row shows the pending request once it is sent.
 */
export function SaleRequestDialog({
  artworkId,
  artworkTitle,
  current,
  max,
  triggerLabel,
  defaultOpen = false,
}: SaleRequestDialogProps) {
  const router = useRouter();
  const countId = useId();
  const noteId = useId();
  const initial = clampAvailableToSell(current >= max ? current - 1 : current + 1, max);
  const [open, setOpen] = useState(defaultOpen);
  const [count, setCount] = useState(initial);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const stepUp = useStepUp({ returnTo: SELLING_ROUTES.editions });
  const draft = describeSaleRequestDraft(count, current, max);
  // Only the count can error (the note is free text): its message shows under it only.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  function reset(nextOpen: boolean) {
    if (pending) return;
    setOpen(nextOpen);
    if (nextOpen) {
      setCount(initial);
      setNote("");
      setError(null);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.canSubmit) return;
    send();
  }

  function send() {
    setError(null);
    startTransition(async () => {
      const trimmed = note.trim();
      const result = await requestSaleChangeAction({
        artworkId,
        requestedCount: count,
        ...(trimmed ? { note: trimmed } : {}),
      });
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "request_sale", retry: send });
        return;
      }
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  const formId = useId();

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        aria-label={`${triggerLabel} for ${artworkTitle}`}
        onClick={() => reset(true)}
      >
        {triggerLabel}
      </Button>
      <Dialog
        open={open}
        onOpenChange={reset}
        title={draft.title}
        description={
          <>
            {artworkTitle}. You can sell {current} {current === 1 ? "edition" : "editions"} now. lax
            reviews each request.
          </>
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => reset(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="primary"
              loading={pending}
              disabled={!draft.canSubmit}
            >
              {pending ? "Sending…" : draft.submitLabel}
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <ErrorSummary errors={summaryOf(error ? [{ fieldId: countId, message: error }] : [])} />
          <Field
            id={countId}
            label="Editions available to sell"
            description={
              <span aria-live="polite">
                {draft.changeText}. Between {MIN_AVAILABLE_TO_SELL} and {max}, the{" "}
                {max === 1 ? "print" : "prints"} you hold that are not sold or reserved.
              </span>
            }
            error={error}
            announce
          >
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="icon-md"
                aria-label="One fewer"
                aria-controls={countId}
                disabled={pending || count <= MIN_AVAILABLE_TO_SELL}
                onClick={() => setCount((value) => clampAvailableToSell(value - 1, max))}
              >
                <StepIcon kind="minus" />
              </Button>
              <TextInput
                type="number"
                inputMode="numeric"
                min={MIN_AVAILABLE_TO_SELL}
                max={max}
                step={1}
                value={count}
                disabled={pending}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (event.target.value !== "") setCount(clampAvailableToSell(value, max));
                }}
                boxClassName="w-20 flex-none"
                className="text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon-md"
                aria-label="One more"
                aria-controls={countId}
                disabled={pending || count >= max}
                onClick={() => setCount((value) => clampAvailableToSell(value + 1, max))}
              >
                <StepIcon kind="plus" />
              </Button>
            </div>
          </Field>

          <Field id={noteId} label="Note for lax" optional>
            <TextArea
              rows={3}
              maxLength={SALE_REQUEST_NOTE_MAX}
              value={note}
              disabled={pending}
              placeholder="For example, why you'd like to sell more now"
              onChange={(event) => setNote(event.target.value)}
            />
            <span aria-hidden="true" className="self-end text-lax-12 tabular-nums text-lax-muted">
              {note.length}/{SALE_REQUEST_NOTE_MAX}
            </span>
          </Field>
        </form>
      </Dialog>
      <StepUpDialog stepUp={stepUp} />
    </>
  );
}
