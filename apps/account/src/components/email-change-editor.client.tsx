"use client";

import { CARD } from "@/components/account-ui";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import {
  cancelEmailChangeAction,
  startEmailChangeAction,
} from "@/server/application/account-identity-actions.server";
import type { AccountActionResult } from "@/server/domain/account-action-result";
import { Button, ErrorSummary, Field, TextInput, useFormErrors } from "@auction/ui/lax";
import { NoticeLive, Notice as StatusNotice } from "@auction/ui/lax/notice-live";
import { useRaisedRef } from "@auction/ui/lax/raised";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type EmailChangeEditorProps = {
  /** The address a change is waiting on, shown in full; null when none is in progress. */
  pendingEmail: string | null;
  /** A change was started and its links have expired; shown until the person starts again. */
  pendingExpired?: boolean;
  /** Where to come back to after a fresh sign-in, which starting a change may require. */
  returnTo: string;
};

type Notice = { kind: "error" | "success"; message: string };

/**
 * Change email, in place. Starting a change emails a link to the current and the new address;
 * nothing changes until both are followed, so this form only asks for the new address. While a
 * change is waiting the person sees which address it is for, and can cancel or start again.
 */
export function EmailChangeEditor({
  pendingEmail,
  pendingExpired = false,
  returnTo,
}: EmailChangeEditorProps) {
  const raise = useRaisedRef<HTMLDivElement>();
  const inputId = useId();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, startTransition] = useTransition();
  const stepUp = useStepUp({ returnTo });
  // One field: its message shows under it only; the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  function run(action: () => Promise<AccountActionResult>, after: () => void) {
    startTransition(async () => {
      const result = await action();
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "change_email", retry: () => run(action, after) });
        return;
      }
      if (result.status === "error") {
        setNotice({ kind: "error", message: result.message });
        return;
      }
      setNotice({ kind: "success", message: result.message });
      after();
      router.refresh();
    });
  }

  function send() {
    const trimmed = email.trim();
    if (!trimmed) {
      setNotice({ kind: "error", message: "Enter your new email address." });
      return;
    }
    run(
      () => startEmailChangeAction(trimmed),
      () => {
        setEditing(false);
        setEmail("");
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {pendingEmail ? (
        <p className="text-sm text-on-surface">
          Waiting for you to confirm the change to{" "}
          <span className="font-medium break-all">{pendingEmail}</span>. Open the links we emailed
          to both addresses.
        </p>
      ) : null}
      {pendingExpired && !pendingEmail ? (
        <p className="text-sm text-on-surface">Your request expired. Start again.</p>
      ) : null}
      {editing ? (
        <form
          className={`flex flex-col gap-4 ${CARD} p-4 sm:p-6`}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <ErrorSummary
            errors={summaryOf(
              notice?.kind === "error" ? [{ fieldId: inputId, message: notice.message }] : [],
            )}
          />
          <Field
            id={inputId}
            label="New email address"
            description="We'll email a link to this address and to your current one. Your email address changes once you open both."
            error={notice?.kind === "error" ? notice.message : null}
            announce
          >
            <TextInput
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (notice) setNotice(null);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="primary" loading={pending}>
              {pending ? "Sending…" : "Send confirmation links"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setNotice(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            {pendingEmail ? "Use a different address" : "Change email"}
          </Button>
          {pendingEmail ? (
            <Button
              type="button"
              variant="secondary"
              loading={pending}
              onClick={() =>
                run(
                  () => cancelEmailChangeAction(),
                  () => undefined,
                )
              }
            >
              {pending ? "Cancelling…" : "Cancel the change"}
            </Button>
          ) : null}
        </div>
      )}
      <NoticeLive>
        {!editing && notice ? (
          <StatusNotice
            inLiveRegion
            ref={raise}
            tone={notice.kind === "error" ? "danger" : "success"}
            title={notice.message}
          />
        ) : null}
      </NoticeLive>
      <StepUpDialog stepUp={stepUp} />
    </div>
  );
}
