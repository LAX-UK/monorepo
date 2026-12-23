"use client";

import {
  type ReinvoiceInput,
  adminReinvoiceResultAction,
} from "@/lib/actions/admin/admin-reinvoice";
import {
  REINVOICE_COPY,
  REINVOICE_STATE_CHANGED_CODES,
  type ReinvoiceVm,
} from "@/lib/admin/reoffer/reinvoice.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import type { ActionResult } from "@/lib/forms/form-result";
import { notify } from "@/lib/ui/notify";
import { ConfirmActionDialog, KeyValueList, Notice, StaffButton } from "@auction/staff-ui";
import type { ReinvoiceResult } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

/** Raises the invoice: the server action, or a stand-in on the fixture page that shows each state. */
export type RaiseReinvoice = (input: ReinvoiceInput) => Promise<ActionResult<ReinvoiceResult>>;

type Props = {
  lotId: string;
  invoiceId: string;
  vm: ReinvoiceVm;
  /** Only the fixture page passes this: everywhere else the real action raises the invoice. */
  raise?: RaiseReinvoice;
};

/** The words under the row's summary: why it is not available, or what the new invoice is. */
function Detail({ children }: { children: React.ReactNode }) {
  return <span className="text-staff-xs text-staff-muted">{children}</span>;
}

/**
 * Re-invoice on the Buyer default card. States: available (the button), not available (with its
 * reason), confirm (the dialog), saving (the dialog's busy state), done (the row says a new invoice
 * was raised), error (kept in the dialog with the reason typed) and no permission (no button).
 * One Idempotency-Key is made each time the dialog opens, so a double submit of the same
 * confirmation raises one invoice; a refusal from the API (already raised, not credited, the lot
 * moved on) stays in the dialog in its own words.
 */
export function ReinvoiceAction({
  lotId,
  invoiceId,
  vm,
  raise = adminReinvoiceResultAction,
}: Props) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The server says the new invoice already exists: the row moves to its done state.
  const [followed, setFollowed] = useState(false);
  const [busy, startTransition] = useTransition();
  const key = useRef<string>("");

  if (vm.kind === "done" || followed) {
    return (
      <span className="flex flex-col" data-testid="reinvoice-done">
        {vm.kind === "done" ? vm.summary : REINVOICE_COPY.done}
        {vm.kind === "done" && vm.detail ? <Detail>{vm.detail}</Detail> : null}
      </span>
    );
  }
  if (vm.kind === "not_available") {
    return (
      <span className="flex flex-col" data-testid="reinvoice-not-available">
        {vm.summary}
        <Detail>{vm.reason}</Detail>
      </span>
    );
  }
  if (vm.kind === "no_permission") {
    return (
      <span className="flex flex-col" data-testid="reinvoice-no-permission">
        <Detail>{vm.summary}</Detail>
      </span>
    );
  }

  const { dialog } = vm;
  const openDialog = () => {
    key.current = crypto.randomUUID();
    setFailure(null);
    setOpen(true);
  };
  const confirm = ({ reason }: { reason: string }) => {
    setFailure(null);
    startTransition(async () => {
      const result = await raise({
        lotId,
        invoiceId,
        reason,
        idempotencyKey: key.current,
      });
      if (!result.ok) {
        if (stepUp.handle(result, "raise a new invoice")) {
          setOpen(false);
          return;
        }
        // The sale moved on while the dialog was open: say so, then show the card as it now is.
        if (result.errorCode && REINVOICE_STATE_CHANGED_CODES.has(result.errorCode)) {
          router.refresh();
          if (result.errorCode === "already_followed") {
            setOpen(false);
            setFollowed(true);
            return;
          }
        }
        setFailure(result.error);
        return;
      }
      setOpen(false);
      const paid = result.data?.paid === true;
      notify.success(paid ? REINVOICE_COPY.successPaid : REINVOICE_COPY.success, {
        description: paid ? REINVOICE_COPY.successPaidDetail : REINVOICE_COPY.successDetail,
      });
      router.refresh();
    });
  };

  return (
    <span className="flex flex-col items-start gap-2" data-testid="reinvoice-available">
      <span>{vm.summary}</span>
      <StaffButton size="sm" variant="secondary" onClick={openDialog}>
        {vm.actionLabel}
      </StaffButton>
      <ConfirmActionDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !busy) setOpen(false);
        }}
        title={dialog.title}
        description={dialog.description}
        confirmLabel={dialog.confirmLabel}
        loading={busy}
        onConfirm={confirm}
        reason={{
          label: REINVOICE_COPY.reasonLabel,
          description: REINVOICE_COPY.reasonHelp,
          maxLength: 1000,
          placeholder: REINVOICE_COPY.reasonPlaceholder,
        }}
      >
        <KeyValueList items={dialog.facts} />
        <Notice tone="info" title="Tell the buyer">
          {dialog.contactBuyer}
        </Notice>
        {failure ? (
          <Notice tone="danger" alert title={REINVOICE_COPY.failureTitle}>
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </span>
  );
}
