"use client";

import { adminRecordBuyerDefaultResultAction } from "@/lib/actions/admin";
import {
  adminLoadBuyerDefaultFactsAction,
  adminLoadReofferPreviewAction,
  adminStartReofferResultAction,
} from "@/lib/actions/admin/admin-reoffers";
import { NO_NEXT_BIDDER_COPY } from "@/lib/admin/reoffer/reoffer-copy";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  ChoiceFieldset,
  ChoiceRow,
  ConfirmActionDialog,
  Notice,
  StaffCheckbox,
  StaffRadio,
  StaffRadioGroup,
  formatStaffDateTime,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { ReofferPreview } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback, useId, useRef, useState, useTransition } from "react";

/** Where the lot goes once its sale is cancelled. */
export type BuyerDefaultOutcomeChoice = "returned_to_inventory" | "offered_to_underbidder";

/** Who the second option would offer the lot to: read when the dialog opens. */
export type NextBidderState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; preview: ReofferPreview };

const RETURN_OPTION = {
  value: "returned_to_inventory",
  label: "Return to inventory",
  description:
    "The lot goes back to draft at its starting price. Its bid history is kept, marked as not winning.",
} as const;

/** The next bidder in a quiet box under the option, so staff see who they would be offering to. */
function NextBidderLine({ preview }: { preview: ReofferPreview }) {
  const { next } = preview;
  if (!next) return null;
  return (
    <span
      className="mt-2 flex flex-col gap-0.5 rounded-staff-md border border-staff-line-subtle bg-staff-sunken px-3 py-2 text-staff-xs text-staff-muted"
      data-testid="next-bidder"
    >
      <span>
        <span className="font-medium text-staff-fg">{next.accountName ?? "The next bidder"}</span>
        {" · their bid "}
        {formatStaffMoney(next.bidMinor)} on {formatStaffDateTime(next.placedAt)}
      </span>
      {next.belowReserve ? <span>Their bid is below the reserve.</span> : null}
      {next.othersAfter > 0 ? (
        <span>
          {next.othersAfter} other {next.othersAfter === 1 ? "bidder" : "bidders"} after them
        </span>
      ) : null}
    </span>
  );
}

function offerOption(next: NextBidderState): {
  label: string;
  description: string;
  disabled: boolean;
  detail: React.ReactNode;
} {
  const label = "Offer to the next bidder";
  if (next.status === "loading") {
    return { label, description: "Checking who bid next…", disabled: true, detail: null };
  }
  if (next.status === "ready" && !next.preview.next) {
    const reason = next.preview.noneReason ?? "no_other_bidder";
    return { label, description: NO_NEXT_BIDDER_COPY[reason], disabled: true, detail: null };
  }
  return {
    label,
    description:
      "Asks the seller first, then offers the lot to the next bidder at their own bid. You send the offer once the seller agrees.",
    disabled: false,
    detail: next.status === "ready" ? <NextBidderLine preview={next.preview} /> : null,
  };
}

export type BuyerDefaultDialogViewProps = {
  open: boolean;
  lotTitle: string;
  busy: boolean;
  /** The API's refusal, kept in the dialog with what was typed. */
  failure: string | null;
  /** The facts call was refused for lack of access: nothing can be confirmed from here. */
  confirmBlocked: boolean;
  outcome: BuyerDefaultOutcomeChoice;
  restrict: boolean;
  nextBidder: NextBidderState;
  /** The payment is held for checks with no money received, so a default cancels it. */
  cancelsHeldPayment: boolean;
  onOutcomeChange: (outcome: BuyerDefaultOutcomeChoice) => void;
  onRestrictChange: (restrict: boolean) => void;
  onConfirm: (details: { reason: string }) => void;
  onOpenChange: (open: boolean) => void;
};

/** The dialog itself, with no data fetching: the hook below drives it. */
export function BuyerDefaultDialog(props: BuyerDefaultDialogViewProps) {
  const radioName = useId();
  const restrictId = useId();
  const { busy } = props;
  return (
    <ConfirmActionDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={`Record a buyer default for ${props.lotTitle}?`}
      description="Use this when the buyer has not paid and the sale is being cancelled. The invoice is cancelled with a credit note and kept on record, and no seller payout is made."
      confirmLabel="Record buyer default"
      tone="danger"
      loading={busy}
      confirmDisabled={props.confirmBlocked}
      onConfirm={props.onConfirm}
      reason={{
        label: "Reason",
        description: "Kept in the audit log and with the lot.",
        maxLength: 1000,
        placeholder: "For example: no payment after two reminders and no reply from the buyer.",
      }}
    >
      {props.cancelsHeldPayment ? (
        <Notice tone="info" title="Payment held">
          The payment is held for checks and no money is recorded on it. Before it is cancelled we
          check with Stripe that none was received; if that check fails or money is found, the
          default is not recorded.
        </Notice>
      ) : null}
      {props.failure ? (
        <Notice tone="danger" alert title="That did not go through">
          {props.failure}
        </Notice>
      ) : null}
      <ChoiceFieldset legend="What happens to the lot?" disabled={busy}>
        <StaffRadioGroup
          name={radioName}
          value={props.outcome}
          onValueChange={(value) => props.onOutcomeChange(value as BuyerDefaultOutcomeChoice)}
        >
          {[
            RETURN_OPTION,
            { ...offerOption(props.nextBidder), value: "offered_to_underbidder" as const },
          ].map((option) => {
            const id = `${radioName}-${option.value}`;
            const disabled = busy || ("disabled" in option && option.disabled);
            return (
              <ChoiceRow
                key={option.value}
                htmlFor={id}
                label={option.label}
                description={
                  <>
                    {option.description}
                    {"detail" in option ? option.detail : null}
                  </>
                }
                disabled={disabled}
                control={<StaffRadio id={id} value={option.value} disabled={disabled} />}
              />
            );
          })}
        </StaffRadioGroup>
      </ChoiceFieldset>
      <ChoiceRow
        htmlFor={restrictId}
        label="Pause the buyer's bidding"
        description="Suspends their account until staff lift it. The buyer is told."
        disabled={busy}
        control={
          <StaffCheckbox
            id={restrictId}
            checked={props.restrict}
            disabled={busy}
            onCheckedChange={(on) => props.onRestrictChange(on === true)}
          />
        }
      />
    </ConfirmActionDialog>
  );
}

type Target = { id: string; title: string };

/**
 * The Buyer default action on an ended lot with a winner: voids the unpaid invoice (kept on
 * record), cancels the sale, tells the buyer and the seller, and sends the lot back to inventory
 * or starts an offer to the next bidder, which asks the seller first. Staff may also pause the
 * buyer's bidding. The reason is required and audited; a refusal from the API (paid, held for
 * checks) stays in the dialog. The next bidder is read when the dialog opens.
 */
export function useBuyerDefaultDialog() {
  const router = useRouter();
  const [target, setTarget] = useState<Target | null>(null);
  const [outcome, setOutcome] = useState<BuyerDefaultOutcomeChoice>("returned_to_inventory");
  const [restrict, setRestrict] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Set when the facts call is refused with 403: the default cannot be recorded by this person.
  const [accessDenied, setAccessDenied] = useState(false);
  // The next bidder is kept with the lot it was read for, and shown only for that lot: a slow
  // answer for a lot the dialog has since moved on from can never show under another lot.
  const [preview, setPreview] = useState<{ lotId: string; state: NextBidderState } | null>(null);
  // Whether the default cancels a held payment is read from the default's own facts, apart from
  // the next bidder, and kept with its lot in the same way.
  const [heldFor, setHeldFor] = useState<{ lotId: string; cancels: boolean } | null>(null);
  const openFor = useRef<string | null>(null);
  const [busy, startTransition] = useTransition();
  const stepUp = useAdminStepUp();
  const nextBidder: NextBidderState =
    target && preview?.lotId === target.id ? preview.state : { status: "loading" };

  const cancelsHeldPayment = target !== null && heldFor?.lotId === target.id && heldFor.cancels;

  const open = useCallback((next: Target) => {
    setOutcome("returned_to_inventory");
    setRestrict(false);
    setFailure(null);
    setAccessDenied(false);
    setPreview(null);
    setHeldFor(null);
    setTarget(next);
    openFor.current = next.id;
    const settle = (state: NextBidderState) => {
      if (openFor.current === next.id) setPreview({ lotId: next.id, state });
    };
    adminLoadBuyerDefaultFactsAction(next.id).then(
      (result) => {
        if (openFor.current !== next.id) return;
        if (result.ok && result.data) {
          setHeldFor({ lotId: next.id, cancels: result.data.cancelsHeldPayment });
        } else if (!result.ok && result.status === 403) {
          setFailure(result.error);
          setAccessDenied(true);
        }
      },
      () => undefined,
    );
    adminLoadReofferPreviewAction(next.id).then(
      (result) =>
        settle(
          result.ok && result.data
            ? { status: "ready", preview: result.data }
            : { status: "failed" },
        ),
      () => settle({ status: "failed" }),
    );
  }, []);

  const close = () => {
    openFor.current = null;
    setFailure(null);
    setAccessDenied(false);
    setTarget(null);
  };

  const confirm = ({ reason }: { reason: string }) => {
    const current = target;
    if (!current) return;
    setFailure(null);
    startTransition(async () => {
      const result = await adminRecordBuyerDefaultResultAction(current.id, {
        outcome,
        reason,
        restrictBidding: restrict,
      });
      if (!result.ok) {
        if (stepUp.handle(result, "record a buyer default")) {
          close();
          return;
        }
        setFailure(result.error);
        return;
      }
      close();
      if (outcome === "offered_to_underbidder") {
        await startOffer(current);
      } else {
        notify.success(`Buyer default recorded for ${current.title}`, {
          description: "The buyer and the seller have been told.",
        });
      }
      router.refresh();
    });
  };

  /** The default is recorded; if the offer cannot start, the lot page offers it again. */
  const startOffer = async (current: Target) => {
    const started = await adminStartReofferResultAction(current.id);
    if (started.ok) {
      const asked = started.data?.status !== "ready";
      notify.success(
        asked
          ? "Re-offer started: the seller has been asked"
          : "Re-offer started: it is ready to send",
        {
          description: `Buyer default recorded for ${current.title}.`,
        },
      );
      return;
    }
    // The default stands on its own. A fresh sign-in is asked for here; once back, staff start
    // the offer from the lot page, which offers it again.
    if (stepUp.handle(started, "start this offer")) {
      notify.success(`Buyer default recorded for ${current.title}`, {
        description: "Confirm it’s you, then start the offer from the lot page.",
      });
      return;
    }
    notify.error("Buyer default recorded, but the offer did not start", {
      description: `${started.error} Start it from the lot page.`,
    });
  };

  const dialog = (
    <>
      <BuyerDefaultDialog
        open={target !== null}
        lotTitle={target?.title ?? "this lot"}
        busy={busy}
        failure={failure}
        confirmBlocked={accessDenied}
        outcome={outcome}
        restrict={restrict}
        nextBidder={nextBidder}
        cancelsHeldPayment={cancelsHeldPayment}
        onOutcomeChange={setOutcome}
        onRestrictChange={setRestrict}
        onConfirm={confirm}
        onOpenChange={(next) => {
          if (!next && !busy) close();
        }}
      />
      {stepUp.dialog}
    </>
  );

  return { open, dialog };
}
