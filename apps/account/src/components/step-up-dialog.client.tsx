"use client";

import { STEP_UP_COPY } from "@/lib/step-up";
import { Button, Dialog } from "@auction/ui/lax";
import type { ReactNode } from "react";
import type { StepUp } from "./use-step-up.client";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` is the final destructive confirm; the others use the primary button. */
  tone?: "danger" | "warning" | "info";
  loading?: boolean;
  /** Replaces the confirm label while loading ("Removing…"); "Working…" when not given. */
  loadingLabel?: string;
  onConfirm: () => void | Promise<void>;
};

/** An Account confirmation: a kit dialog with Cancel and one confirm button. */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  loadingLabel = "Working…",
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <Button variant="secondary" disabled={loading} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={loading}
            onClick={() => void onConfirm()}
          >
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-lax-ui text-lax-muted">{body}</div>
    </Dialog>
  );
}

type StepUpDialogProps = {
  stepUp: StepUp;
  /**
   * The action's own confirmation, when it has one ("Sign out this device?"). "Confirm it's you"
   * then takes its place in the same dialog, and Cancel closes both. Without one, "Confirm it's
   * you" opens on its own over the page.
   */
  action?: ConfirmDialogProps | null;
};

/**
 * "Confirm it's you" for every Account action that can need a recent sign-in: one dialog, one set
 * of words. Continue opens the sign-in in a small window, or a full page when the window cannot
 * open, so the words never promise either.
 */
export function StepUpDialog({ stepUp, action }: StepUpDialogProps) {
  const { state, reason } = stepUp;
  if (state.phase === "idle" || !reason) return action ? <ConfirmDialog {...action} /> : null;
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (open) return;
        stepUp.cancel();
        action?.onOpenChange(false);
      }}
      title={STEP_UP_COPY.title}
      body={
        <>
          <p>{STEP_UP_COPY.why[reason]}</p>
          {state.phase === "waiting" ? <p className="mt-3">{STEP_UP_COPY.waiting}</p> : null}
          {state.phase === "confirm" && state.notConfirmed ? (
            <output className="mt-3 block">{STEP_UP_COPY.notConfirmed}</output>
          ) : null}
        </>
      }
      confirmLabel={STEP_UP_COPY.continueLabel}
      tone="warning"
      onConfirm={stepUp.continue}
    />
  );
}
