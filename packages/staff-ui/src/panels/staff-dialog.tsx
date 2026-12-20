"use client";

import { Field, TextArea, TextInput } from "@auction/ui/lax";
import { DenseDialog } from "@auction/ui/lax/dialog-dense";
import * as React from "react";
import { useStaffLayer } from "../lib/staff-layer.js";
import { StaffButton } from "../primitives/button.js";

export type StaffDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** 440px; `md` 560px for forms; `lg` 960px for looking at images. */
  size?: "sm" | "md" | "lg";
  /** Where focus lands when the dialog opens; by default the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
};

/**
 * Where focus goes on closing when the control that opened the dialog is gone (a row menu that
 * unmounted, a list that re-rendered): the page's main landmark, focusable on request, not body.
 */
export function focusStaffMain(): HTMLElement | null {
  const main = document.getElementById("main-content") ?? document.querySelector("main");
  if (!(main instanceof HTMLElement)) return null;
  if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
  return main;
}

/**
 * A focused task or confirmation over the page: the kit's dense dialog (440px, 560px for `md`,
 * 960px for `lg`). A tall body scrolls between the fixed title and footer, so the actions stay in
 * reach on a phone. The body and footer sit in a staff layer scope, so staff controls inside keep
 * the staff colours and product accent in a layer portalled out of the shell.
 */
export function StaffDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "sm",
  initialFocusRef,
}: StaffDialogProps) {
  const staffLayer = useStaffLayer();
  return (
    <DenseDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size={size}
      initialFocusRef={initialFocusRef}
      returnFocusFallback={focusStaffMain}
      footer={
        footer ? (
          <div {...staffLayer} className="contents">
            {footer}
          </div>
        ) : undefined
      }
    >
      {children ? (
        <div {...staffLayer} className="contents">
          {children}
        </div>
      ) : null}
    </DenseDialog>
  );
}

/** A required, audited reason for a consequential action ("Why are you banning this bidder?"). */
export type ConfirmReason = {
  label: string;
  /** Guidance under the label, e.g. who will read it. */
  description?: React.ReactNode;
  /** Fewest characters accepted; at least 1. */
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  /**
   * A one-line answer, such as a bank or transfer reference, in a single-line field where Enter
   * confirms. Reasons in sentences keep the default multi-line field.
   */
  singleLine?: boolean;
  /** Said when the field is left empty, e.g. "Enter the reference from the transfer." */
  missingMessage?: string;
};

/** The warning tone's confirm button: an amber fill with a dark label, in every state. */
const WARNING_CONFIRM =
  "bg-staff-warning-solid text-staff-on-warning hover:bg-staff-warning-solid-hover active:bg-staff-warning-solid-pressed";

export type ConfirmActionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A question naming the action and the record: "Refund £20.00 to Ada Lovelace?" */
  title: string;
  /** What will happen, plainly, including what cannot be undone. */
  description: React.ReactNode;
  /** Repeats the verb and amount: "Refund £20.00". Never "OK" or "Yes". */
  confirmLabel: string;
  /**
   * "Cancel" by default; leave it. Use "Keep <object>" ("Keep sale") only when the action itself
   * is a cancel ("Cancel sale"), so the two buttons never both say Cancel. Never "Not now",
   * "Keep it", "Go back" or "Keep editing".
   */
  cancelLabel?: string;
  /**
   * `default` for ordinary actions; `danger` (red) for destructive ones that cannot be undone;
   * `warning` (amber) for risky ones that can be undone. The confirm button stays primary weight.
   */
  tone?: "default" | "danger" | "warning";
  loading?: boolean;
  /** Called with the reason, when one is asked for. */
  onConfirm: (details: { reason: string }) => void;
  /** Asks for a reason, kept in the audit log; confirming checks it is long enough. */
  reason?: ConfirmReason;
  /**
   * For rare, catastrophic actions only: the person types this text (the record's name or
   * reference) and the confirm button stays disabled until it matches exactly.
   */
  typedConfirmation?: string;
  /**
   * Keeps the confirm button disabled while this is true, for an acknowledgement the caller gates
   * on (a checkbox in `children`). The button re-enables when the caller clears it.
   */
  confirmDisabled?: boolean;
  children?: React.ReactNode;
};

/**
 * Confirms a consequential action. Says exactly what will happen; the confirm button repeats the
 * verb and amount ("Refund £20.00"), danger actions are red and risky-but-undoable ones amber. The dismiss button says
 * "Cancel" (see `cancelLabel` for the one exception). Focus starts on it, so Enter never confirms
 * by accident. Friction scales with damage: add
 * a `reason` for actions that are audited, and `typedConfirmation` for the catastrophic few.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  loading = false,
  onConfirm,
  reason,
  typedConfirmation,
  confirmDisabled = false,
  children,
}: ConfirmActionDialogProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const reasonRef = React.useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const typedRef = React.useRef<HTMLInputElement>(null);
  const [reasonText, setReasonText] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState("");
  const minLength = Math.max(1, reason?.minLength ?? 1);

  React.useEffect(() => {
    if (open) return;
    setReasonText("");
    setReasonError(null);
    setTyped("");
  }, [open]);

  const typedMatches = typedConfirmation === undefined || typed === typedConfirmation;
  // Cancel takes focus first, even when there is a reason or phrase to type, so Enter or a
  // stray key never starts the action; the person tabs on to the field.
  const initialFocusRef = cancelRef;

  const confirm = () => {
    const trimmed = reasonText.trim();
    if (reason && trimmed.length < minLength) {
      setReasonError(
        trimmed.length === 0 && reason.missingMessage
          ? reason.missingMessage
          : minLength > 1
            ? `Enter a reason of at least ${minLength} characters.`
            : `Enter ${reason.label.toLowerCase()}.`,
      );
      reasonRef.current?.focus();
      return;
    }
    if (!typedMatches || confirmDisabled) return;
    onConfirm({ reason: trimmed });
  };

  return (
    <StaffDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      initialFocusRef={initialFocusRef}
      footer={
        <>
          <StaffButton
            ref={cancelRef}
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {cancelLabel}
          </StaffButton>
          <StaffButton
            variant={tone === "danger" ? "danger" : "primary"}
            className={tone === "warning" ? WARNING_CONFIRM : undefined}
            loading={loading}
            disabled={!typedMatches || confirmDisabled}
            onClick={confirm}
          >
            {confirmLabel}
          </StaffButton>
        </>
      }
    >
      {children || reason || typedConfirmation !== undefined ? (
        <div className="flex flex-col gap-4">
          {children}
          {reason ? (
            <Field
              label={reason.label}
              description={reason.description}
              error={reasonError}
              disabled={loading}
            >
              {reason.singleLine ? (
                <TextInput
                  ref={reasonRef}
                  value={reasonText}
                  maxLength={reason.maxLength ?? 500}
                  placeholder={reason.placeholder}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setReasonText(event.target.value);
                    if (reasonError && event.target.value.trim().length >= minLength) {
                      setReasonError(null);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    if (!loading) confirm();
                  }}
                />
              ) : (
                <TextArea
                  ref={reasonRef}
                  value={reasonText}
                  maxLength={reason.maxLength ?? 500}
                  placeholder={reason.placeholder}
                  onChange={(event) => {
                    setReasonText(event.target.value);
                    if (reasonError && event.target.value.trim().length >= minLength) {
                      setReasonError(null);
                    }
                  }}
                />
              )}
            </Field>
          ) : null}
          {typedConfirmation !== undefined ? (
            <Field
              label={
                <span>
                  Type{" "}
                  <span className="rounded-staff-xs bg-staff-sunken px-1 font-mono text-staff-fg">
                    {typedConfirmation}
                  </span>{" "}
                  to confirm
                </span>
              }
              disabled={loading}
            >
              <TextInput
                ref={typedRef}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && typed === typedConfirmation) {
                    event.preventDefault();
                    confirm();
                  }
                }}
              />
            </Field>
          ) : null}
        </div>
      ) : null}
    </StaffDialog>
  );
}
