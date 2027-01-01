"use client";

import { adminSetSaleRegistrationBidLimitResultAction } from "@/lib/actions/admin";
import { readBidLimitDraft } from "@/lib/admin/sale-registrations/bid-limit-draft";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import { Field, MoneyInput, Notice, StaffFormDialog, formatStaffMoney } from "@auction/staff-ui";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import {
  type ParsedPence,
  formatPenceAsPounds,
  parsePoundsToPence,
} from "@auction/ui/lib/money-parse";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

/** The approved registration whose limit is being set. */
export type BidLimitTarget = {
  registrationId: string;
  /** The name staff know the bidder by. */
  bidder: string;
  /** The limit they have now, in pence; null when they have none. */
  limitMinor: number | null;
};

type Props = {
  saleId: string;
  currency: string;
  target: BidLimitTarget;
  onClose: () => void;
};

/**
 * Sets, changes or removes one registration's bid limit. A refusal stays in the dialog with what
 * was typed; a stale sign-in opens "Confirm it's you".
 */
export function BidLimitDialog({ saleId, currency, target, onClose }: Props) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const fieldId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<ParsedPence>(() =>
    parsePoundsToPence(target.limitMinor == null ? "" : formatPenceAsPounds(target.limitMinor)),
  );
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** The registration moved on while the dialog was open: there is nothing left to save. */
  const [stale, setStale] = useState(false);
  const [busy, startTransition] = useTransition();
  const { fail, announce } = useFormErrors({ fieldCount: 1, singleFieldId: fieldId });

  const { bidder, limitMinor } = target;
  const hasLimit = limitMinor != null;
  const title = hasLimit ? "Change bid limit" : "Set bid limit";
  const removing = hasLimit && !typed.ok && typed.reason === "empty";
  const submitLabel = removing ? "Remove limit" : hasLimit ? "Change limit" : "Set limit";

  const submit = () => {
    const draft = readBidLimitDraft(typed, { hasLimit });
    if (!draft.ok) {
      setError(draft.error);
      fail();
      return;
    }
    setError(null);
    setFailure(null);
    startTransition(async () => {
      const result = await adminSetSaleRegistrationBidLimitResultAction({
        saleId,
        registrationId: target.registrationId,
        bidLimit: draft.bidLimit,
      }).catch(() => null);
      if (!result) {
        setFailure("The request did not reach the server. Try again.");
        return;
      }
      if (!result.ok) {
        if (stepUp.handle(result, "change this bid limit")) return;
        if (result.errorCode === "registration_not_approved" || result.status === 404) {
          setStale(true);
          router.refresh();
          return;
        }
        setFailure(result.error);
        return;
      }
      notify.success(
        draft.bidLimit == null
          ? `Bid limit removed for ${bidder}`
          : `Bid limit for ${bidder} set to ${formatStaffMoney(draft.bidLimit * 100, currency)}`,
      );
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <StaffFormDialog
        open
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={title}
        description={
          limitMinor == null
            ? `${bidder} has no bid limit in this sale. They are told when you set one.`
            : `${bidder} can bid up to ${formatStaffMoney(limitMinor, currency)} in this sale. Bids already placed stand, and they are told about a change.`
        }
        submitLabel={submitLabel}
        pending={busy}
        {...(stale
          ? { submitDisabled: true, submitDisabledReason: "This registration has changed" }
          : {})}
        onSubmit={submit}
        initialFocusRef={inputRef}
      >
        {stale ? (
          <Notice tone="danger" alert title="The limit was not saved">
            This registration is no longer approved. Close this to see where it stands now.
          </Notice>
        ) : null}
        {failure ? (
          <Notice tone="danger" alert title="The limit was not saved">
            {failure}
          </Notice>
        ) : null}
        <Field
          id={fieldId}
          label="Bid limit"
          description={
            hasLimit
              ? "Whole pounds, before the buyer's premium. Leave it empty to remove the limit."
              : "Whole pounds, before the buyer's premium."
          }
          error={error}
          announce={announce}
          disabled={busy || stale}
        >
          <MoneyInput
            ref={inputRef}
            value={typed.ok ? typed.pence : null}
            onValueChange={(_pence, parsed) => {
              setTyped(parsed);
              setError(null);
            }}
          />
        </Field>
      </StaffFormDialog>
      {stepUp.dialog}
    </>
  );
}
