"use client";

import { CARD } from "@/components/account-ui";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import {
  removePhoneAction,
  sendPhoneCodeAction,
  verifyPhoneAction,
} from "@/server/application/account-identity-actions.server";
import type { AccountActionResult } from "@/server/domain/account-action-result";
import {
  REMOVE_PHONE_CONFIRM,
  normalisePhoneInput,
  phoneEntryLabel,
} from "@/server/domain/account-contact.vm";
import { ACCOUNT_PHONE_CODE_LENGTH } from "@auction/identity-contracts/account";
import { Button, ErrorSummary, Field, FieldError, TextInput, useFormErrors } from "@auction/ui/lax";
import { NoticeLive, Notice as StatusNotice } from "@auction/ui/lax/notice-live";
import { useRaisedRef } from "@auction/ui/lax/raised";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type PhoneEditorProps = {
  /** The number on file, in international form; null when there is none. */
  phone: string | null;
  phoneVerified: boolean;
  /** Where to come back to after a fresh sign-in, which sending a code may require. */
  returnTo: string;
};

type Step = { kind: "idle" } | { kind: "enter" } | { kind: "code"; target: string };
type Notice = { kind: "error" | "success"; message: string };

/**
 * Add, change or verify the phone number. A code is texted to the number and the number is
 * saved only when the code is entered, so a typo can never put someone else's number on the
 * account. Each step needs a recent sign-in; when the issuer says it is too old the person
 * confirms it's them and the step runs again.
 */
export function PhoneEditor({ phone, phoneVerified, returnTo }: PhoneEditorProps) {
  const raise = useRaisedRef<HTMLDivElement>();
  const phoneId = useId();
  const codeId = useId();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const stepUp = useStepUp({ returnTo });
  // One field: its message shows under it only; the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  function run(action: () => Promise<AccountActionResult>, onOk: () => void) {
    startTransition(async () => {
      const result = await action();
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "change_phone", retry: () => run(action, onOk) });
        return;
      }
      if (result.status === "error") {
        setNotice({ kind: "error", message: result.message });
        return;
      }
      setNotice({ kind: "success", message: result.message });
      onOk();
    });
  }

  function sendCode(target: string, next: Step) {
    run(
      () => sendPhoneCodeAction(target),
      () => {
        setCode("");
        setStep(next);
      },
    );
  }

  function submitNumber() {
    const target = normalisePhoneInput(number);
    if (!target) {
      setNotice({
        kind: "error",
        message: "Enter your phone number with its country code, for example +44 7700 900123.",
      });
      return;
    }
    sendCode(target, { kind: "code", target });
  }

  function submitCode(target: string) {
    run(
      () => verifyPhoneAction(target, code),
      () => {
        setStep({ kind: "idle" });
        setNumber("");
        router.refresh();
      },
    );
  }

  function closeRemoval() {
    setConfirmingRemoval(false);
    setRemovalError(null);
  }

  function removeNumber() {
    startTransition(async () => {
      const result = await removePhoneAction();
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "change_phone", retry: removeNumber });
        return;
      }
      if (result.status === "error") {
        setRemovalError(result.message);
        return;
      }
      closeRemoval();
      setNotice({ kind: "success", message: result.message });
      router.refresh();
    });
  }

  function cancel() {
    setStep({ kind: "idle" });
    setNotice(null);
  }

  const fieldError = notice?.kind === "error" ? notice.message : null;
  const summaryFor = (fieldId: string) =>
    summaryOf(fieldError ? [{ fieldId, message: fieldError }] : []);
  // One persistent live region for every step, so the result is announced exactly once. An error
  // on the number or code steps shows (and is announced) under its field instead.
  const shown = notice && (notice.kind === "success" || step.kind === "idle") ? notice : null;
  const live = (
    <NoticeLive>
      {shown ? (
        <StatusNotice
          inLiveRegion
          ref={raise}
          tone={shown.kind === "error" ? "danger" : "success"}
          title={shown.message}
        />
      ) : null}
    </NoticeLive>
  );

  if (step.kind === "enter") {
    return (
      <div className="flex flex-col gap-4">
        <form
          className={`flex flex-col gap-4 ${CARD} p-4 sm:p-6`}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submitNumber();
          }}
        >
          <ErrorSummary errors={summaryFor(phoneId)} />
          <Field
            id={phoneId}
            label="Phone number"
            description="Include your country code. We'll text you a 6-digit code."
            error={fieldError}
            announce
          >
            <TextInput
              name="phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              placeholder="+44 7700 900123"
              value={number}
              onChange={(event) => {
                setNumber(event.target.value);
                if (notice) setNotice(null);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="primary" loading={pending}>
              {pending ? "Sending…" : "Send code"}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
        {live}
        <StepUpDialog stepUp={stepUp} />
      </div>
    );
  }

  if (step.kind === "code") {
    const { target } = step;
    return (
      <div className="flex flex-col gap-4">
        <form
          className={`flex flex-col gap-4 ${CARD} p-4 sm:p-6`}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submitCode(target);
          }}
        >
          <ErrorSummary errors={summaryFor(codeId)} />
          <Field
            id={codeId}
            label="Verification code"
            description={
              <>
                Enter the code we texted to <span className="font-medium break-all">{target}</span>.
              </>
            }
            error={fieldError}
            announce
          >
            <TextInput
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={ACCOUNT_PHONE_CODE_LENGTH}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ""));
                if (notice) setNotice(null);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="primary"
              loading={pending}
              disabled={code.length !== ACCOUNT_PHONE_CODE_LENGTH}
            >
              {pending ? "Checking…" : "Verify number"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => sendCode(target, step)}
            >
              Send a new code
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setNotice(null);
                setStep({ kind: "enter" });
              }}
            >
              Use a different number
            </Button>
          </div>
        </form>
        {live}
        <StepUpDialog stepUp={stepUp} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setNotice(null);
            if (phone && !phoneVerified) sendCode(phone, { kind: "code", target: phone });
            else setStep({ kind: "enter" });
          }}
        >
          {phoneEntryLabel(phone, phoneVerified)}
        </Button>
        {phone ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setNotice(null);
              setConfirmingRemoval(true);
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>
      {live}
      <StepUpDialog
        stepUp={stepUp}
        action={
          confirmingRemoval
            ? {
                open: true,
                onOpenChange: (open) => {
                  if (!open) closeRemoval();
                },
                title: REMOVE_PHONE_CONFIRM.title,
                body: (
                  <>
                    <p>{REMOVE_PHONE_CONFIRM.body}</p>
                    {removalError ? (
                      <div className="mt-3">
                        <FieldError announce>{removalError}</FieldError>
                      </div>
                    ) : null}
                  </>
                ),
                confirmLabel: REMOVE_PHONE_CONFIRM.confirmLabel,
                loading: pending,
                onConfirm: removeNumber,
              }
            : null
        }
      />
    </div>
  );
}
