"use client";

import {
  CEILING_COPY,
  ceilingMoney,
  defaultCeilingHint,
  lotCeilingHint,
  saleCeilingHint,
} from "@/lib/admin/bid-ceiling/bid-ceiling-copy";
import { validateCeilingDraft } from "@/lib/admin/bid-ceiling/bid-ceiling-draft";
import {
  type BidCeilingTarget,
  changeBidCeilingAction,
} from "@/lib/admin/bid-ceiling/bid-ceiling.actions";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { moneyFieldText } from "@/lib/forms/money-field";
import { notify } from "@/lib/ui/notify";
import { parseMoneyToMinorUnits } from "@auction/domain";
import {
  Field,
  FormErrorSummary,
  MoneyInput,
  Notice,
  StaffFormDialog,
  TextArea,
} from "@auction/staff-ui";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import type { BidCeilingView } from "@auction/validators";
import { useId, useRef, useState } from "react";

/** The server action the sheet calls; injectable so the flow can be tested on its own. */
export type ChangeCeilingApi = { change: typeof changeBidCeilingAction };
const SERVER_ACTIONS: ChangeCeilingApi = { change: changeBidCeilingAction };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: BidCeilingTarget;
  /** The ceiling as it stands: what is stored, what applies, and what an empty field falls back to. */
  view: BidCeilingView;
  /** A lot not in a sale falls back to the platform default, not to a sale's ceiling. */
  inSale?: boolean;
  /** What to start the amount at, as pounds; the stored override when not given. */
  initialAmount?: string | null;
  /** Called with the saved view once the change is made. */
  onChanged?: (view: BidCeilingView | null) => void;
  api?: ChangeCeilingApi;
};

function penceOf(amount: string | null): number | null {
  if (!amount) return null;
  return Number(parseMoneyToMinorUnits(amount));
}

/**
 * The sheet that changes a bid ceiling for a lot, a sale or the platform default: the amount,
 * a reason that goes to the audit log, and one button that names the outcome. A refusal from the
 * server is shown under the field and in the error summary, with the amounts it names. A stale
 * sign-in opens the "Confirm it's you" dialog and the same request is sent again.
 */
export function ChangeCeilingSheet({
  open,
  onOpenChange,
  target,
  view,
  inSale = true,
  initialAmount,
  onChanged,
  api = SERVER_ACTIONS,
}: Props) {
  const ids = useId();
  const ceilingId = `${ids}-ceiling`;
  const reasonId = `${ids}-reason`;
  const stepUp = useAdminStepUp();
  const platform = target.kind === "platform";
  const start = initialAmount !== undefined ? initialAmount : view.override;
  const startPence = penceOf(start);
  const [pence, setPence] = useState<number | null>(startPence);
  const [text, setText] = useState(start ?? "");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ ceiling?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const ceilingRef = useRef<HTMLInputElement>(null);
  const { summaryOf, failedSubmits, fail } = useFormErrors({ fieldCount: 2 });

  // A sheet opened again from the lot field starts at what was typed there.
  const lastStart = useRef(start);
  if (open && lastStart.current !== start) {
    lastStart.current = start;
    setPence(startPence);
    setText(start ?? "");
  }

  const reset = () => {
    setPence(startPence);
    setText(start ?? "");
    setReason("");
    setErrors({});
    setFailure(null);
  };

  const label = platform ? CEILING_COPY.defaultLabel : CEILING_COPY.label;
  const hint = platform
    ? defaultCeilingHint(view.maximum)
    : target.kind === "sale"
      ? saleCeilingHint(view.platformDefault)
      : lotCeilingHint({ inherited: view.inherited, inSale });

  const submit = async () => {
    const found = validateCeilingDraft({ ceiling: text, reason }, { amountRequired: platform });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      fail();
      return;
    }
    setFailure(null);
    setPending(true);
    const result = await api
      .change(target, { ceiling: text === "" ? null : text, reason })
      .catch(() => null);
    setPending(false);
    if (!result) {
      setFailure("The request did not reach the server. Try again.");
      return;
    }
    if (!result.ok) {
      if (stepUp.handle(result, "change this ceiling")) return;
      const field = result.fieldErrors;
      if (field?.ceiling?.[0] || field?.reason?.[0]) {
        setErrors({
          ...(field.ceiling?.[0] ? { ceiling: field.ceiling[0] } : {}),
          ...(field.reason?.[0] ? { reason: field.reason[0] } : {}),
        });
        fail();
      } else {
        setFailure(result.error);
      }
      return;
    }
    notify.success(platform ? "Default bid ceiling saved" : "Bid ceiling saved");
    onChanged?.(result.data ?? null);
    onOpenChange(false);
    reset();
  };

  const summary = (
    [
      ["ceiling", ceilingId, errors.ceiling],
      ["reason", reasonId, errors.reason],
    ] as const
  ).flatMap(([, fieldId, message]) => (message ? [{ fieldId, message }] : []));

  return (
    <>
      <StaffFormDialog
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          if (!next) reset();
        }}
        title={platform ? "Change default bid ceiling" : "Change bid ceiling"}
        description={
          platform
            ? `It is ${ceilingMoney(view.effective)} now. Changes need a reason.`
            : `It is ${ceilingMoney(view.effective)} now. A change can only raise it, and needs a reason.`
        }
        submitLabel={CEILING_COPY.saveLabel}
        pending={pending}
        onSubmit={submit}
        initialFocusRef={ceilingRef}
        formLabel={platform ? "Change default bid ceiling" : "Change bid ceiling"}
      >
        <FormErrorSummary errors={summaryOf(summary)} focusKey={failedSubmits} />
        {failure ? (
          <Notice tone="danger" alert title="The ceiling did not change">
            {failure}
          </Notice>
        ) : null}
        <Field id={ceilingId} label={label} description={hint} error={errors.ceiling}>
          <MoneyInput
            ref={ceilingRef}
            value={pence}
            onValueChange={(next, parsed) => {
              setPence(next);
              setText(moneyFieldText(parsed));
              if (errors.ceiling) setErrors(({ ceiling: _cleared, ...rest }) => rest);
            }}
          />
        </Field>
        <Field
          id={reasonId}
          label={CEILING_COPY.reasonLabel}
          description={CEILING_COPY.reasonHint}
          error={errors.reason}
        >
          <TextArea
            rows={3}
            value={reason}
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              if (errors.reason) setErrors(({ reason: _cleared, ...rest }) => rest);
            }}
          />
        </Field>
      </StaffFormDialog>
      {stepUp.dialog}
    </>
  );
}
