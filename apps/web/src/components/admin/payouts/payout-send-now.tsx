"use client";

import { adminSendPayoutNowResultAction } from "@/lib/actions/admin/admin-payouts";
import {
  SEND_NOW_CHECKING,
  SEND_NOW_LABEL,
  SEND_NOW_WARNING,
  type SendNowPreview,
  type SendNowState,
  sendNowClosedReason,
  sendNowConfirmLabel,
  sendNowFailureNotice,
  sendNowMethod,
  sendNowSuccessMessage,
  sendNowTitle,
} from "@/lib/admin/finance/payout-send-now";
import {
  type PayoutsStaffRow,
  formatPayoutAmount,
} from "@/lib/admin/finance/payouts-staff-list.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  ConfirmActionDialog,
  Field,
  KeyValueList,
  Notice,
  StaffButton,
  TextArea,
} from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

type Pending = {
  payout: PayoutsStaffRow;
  /** The destination and the net the person confirms, as the API reported them. */
  preview: Extract<SendNowPreview, { eligible: true }>;
  /** One key per dialog open, so a double click repeats one request. */
  idempotencyKey: string;
} | null;

/**
 * Whether a scheduled payout can be sent now, read from the API when its panel opens (and again
 * when its net changes). Null for a payout Send now does not apply to, or when nothing can load.
 */
export function useSendNowState(
  row: PayoutsStaffRow | null,
  load: ((payoutId: string) => Promise<SendNowPreview | null>) | undefined,
  allowed: boolean,
): SendNowState | null {
  const key = row && load && allowed && row.status === "scheduled" ? `${row.id}:${row.net}` : null;
  const [answer, setAnswer] = useState<{ key: string; state: SendNowState } | null>(null);

  useEffect(() => {
    if (!key || !row || !load) return;
    let current = true;
    load(row.id)
      .then((preview) => (preview ? { status: "ready" as const, preview } : unavailable))
      .catch(() => unavailable)
      .then((state) => {
        if (current) setAnswer({ key, state });
      });
    return () => {
      current = false;
    };
    // The key names the payout and its net: a new net asks again.
  }, [key, load, row]);

  if (!key) return null;
  return answer?.key === key ? answer.state : { status: "loading" };
}

const unavailable = { status: "unavailable" } as const;

/** Send now in a payout panel's footer: open, or closed with the reason (also shown in the body). */
export function SendNowButton({
  state,
  primary,
  onSend,
}: {
  state: SendNowState;
  primary: boolean;
  onSend: (preview: Extract<SendNowPreview, { eligible: true }>) => void;
}) {
  const variant = primary ? "primary" : "secondary";
  if (state.status === "ready" && state.preview.eligible) {
    const { preview } = state;
    return (
      <StaffButton variant={variant} onClick={() => onSend(preview)}>
        {SEND_NOW_LABEL}
      </StaffButton>
    );
  }
  const reason = state.status === "loading" ? SEND_NOW_CHECKING : sendNowClosedReason(state);
  return (
    <StaffButton variant="secondary" disabledReason={reason ?? SEND_NOW_CHECKING}>
      {SEND_NOW_LABEL}
    </StaffButton>
  );
}

/** Why Send now is closed, in words, so the reason is never only in a tooltip. */
export function SendNowClosedNotice({ state }: { state: SendNowState | null }) {
  const reason = sendNowClosedReason(state);
  if (!reason) return null;
  return (
    <Notice tone="info" title="Send now isn't available" className="mb-4">
      {reason}
    </Notice>
  );
}

/**
 * The confirm dialog for Send now: the amount, the seller, the method and where the money goes,
 * with an optional note. When the API asks for a fresh sign-in, the step-up dialog takes over; a
 * press someone else got to first, or one whose figures moved, is answered in the dialog and
 * cannot be repeated from it.
 */
export function usePayoutSendNow() {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const [pending, setPending] = useState<Pending>(null);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState<{ code: string | undefined; message: string } | null>(
    null,
  );
  const [busy, startTransition] = useTransition();

  const open = useCallback(
    (payout: PayoutsStaffRow, preview: Extract<SendNowPreview, { eligible: true }>) => {
      setFailure(null);
      setNote("");
      setPending({ payout, preview, idempotencyKey: crypto.randomUUID() });
    },
    [],
  );
  const close = useCallback(() => {
    setFailure(null);
    setPending(null);
  }, []);

  const send = () => {
    if (!pending) return;
    const { payout, preview, idempotencyKey } = pending;
    const amount = formatPayoutAmount(preview.netAmount, preview.currency);
    setFailure(null);
    startTransition(async () => {
      const result = await adminSendPayoutNowResultAction(payout.id, {
        expectedNetAmount: preview.netAmount,
        note,
        idempotencyKey,
      });
      if (result.ok) {
        close();
        notify.success(sendNowSuccessMessage(amount, payout.seller));
        router.refresh();
        return;
      }
      if (stepUp.handle(result, `pay ${amount} to ${payout.seller}`)) {
        close();
        return;
      }
      setFailure({ code: result.errorCode, message: result.error });
      // A payout that moved or was taken is shown as it is now behind the dialog.
      if (sendNowFailureNotice(result.errorCode, result.error).final) router.refresh();
    });
  };

  const notice = failure ? sendNowFailureNotice(failure.code, failure.message) : null;
  const payout = pending?.payout;
  // The dialog speaks of the amount the request will carry, which is the one read just now.
  const amount = pending
    ? formatPayoutAmount(pending.preview.netAmount, pending.preview.currency)
    : "";
  const moved = payout !== undefined && amount !== payout.net;
  // A refusal the person cannot press through shows only that, as drawn: no facts, no note.
  const finalNotice = notice?.final ? notice : null;

  const dialog = (
    <>
      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(next) => {
          if (!next && !busy) close();
        }}
        title={payout ? sendNowTitle(amount, payout.seller) : SEND_NOW_LABEL}
        description={null}
        confirmLabel={
          finalNotice ? finalNotice.next : payout ? sendNowConfirmLabel(amount) : SEND_NOW_LABEL
        }
        cancelLabel={finalNotice ? "Close" : "Cancel"}
        loading={busy}
        onConfirm={finalNotice ? close : send}
      >
        {pending && payout ? (
          finalNotice ? (
            <Notice tone={finalNotice.tone} alert title={finalNotice.title}>
              {finalNotice.body}
            </Notice>
          ) : (
            <>
              {moved ? (
                <Notice tone="warning" title="The figures changed while you were looking">
                  This payout was {payout.net} in the list and is {amount} now. Check the new total
                  before you pay.
                </Notice>
              ) : null}
              {notice ? (
                <Notice tone={notice.tone} alert title={notice.title}>
                  {notice.body}
                </Notice>
              ) : null}
              <div className="rounded-staff-lg border border-staff-line px-3 py-1">
                <KeyValueList
                  items={[
                    { label: "Seller", value: payout.seller },
                    { label: "Amount", value: amount, numeric: true },
                    { label: "Method", value: sendNowMethod(pending.preview.transfers) },
                    { label: "To", value: pending.preview.destination },
                  ]}
                />
              </div>
              <p className="text-staff-sm text-staff-muted">{SEND_NOW_WARNING}</p>
              <Field label="Note" optional>
                <TextArea
                  value={note}
                  maxLength={500}
                  placeholder="Add a note for the history"
                  disabled={busy}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
            </>
          )
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );

  return { open, dialog };
}
