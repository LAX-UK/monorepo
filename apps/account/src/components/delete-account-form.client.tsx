"use client";

import { CARD } from "@/components/account-ui";
import { ProductText } from "@/components/product-name";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { requestAccountDeletionAction } from "@/server/application/account-identity-actions.server";
import { Button, ErrorSummary, Field, TextInput, useFormErrors } from "@auction/ui/lax";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type DeleteAccountFormProps = {
  /** What the person must type, exactly. */
  phrase: string;
  /** What deleting does, one sentence each, shown above the button. */
  consequences: string[];
  /** Where to come back to after a fresh sign-in, which deleting requires. */
  returnTo: string;
};

/**
 * The confirm step of account deletion. The button stays disabled until the phrase is typed
 * exactly, and the issuer re-checks every product and the sign-in's age when it is pressed, so
 * the page being out of date, or the sign-in being old, can never delete anything by itself.
 */
export function DeleteAccountForm({ phrase, consequences, returnTo }: DeleteAccountFormProps) {
  const inputId = useId();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const stepUp = useStepUp({ returnTo });
  // One field: its message shows under it only; the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });

  function submit() {
    startTransition(async () => {
      const result = await requestAccountDeletionAction(typed);
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "delete_account", retry: submit });
        return;
      }
      if (result.status === "error") {
        setError(result.message);
        // A refusal means something changed since the page loaded: show what is in the way now.
        router.refresh();
        return;
      }
      router.refresh();
    });
  }

  return (
    <>
      <form
        className={`flex flex-col gap-4 ${CARD} p-4 sm:p-6`}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (typed === phrase) submit();
        }}
      >
        <ErrorSummary errors={summaryOf(error ? [{ fieldId: inputId, message: error }] : [])} />
        <ul className="list-disc space-y-2 pl-5 text-sm text-on-surface">
          {consequences.map((line) => (
            <li key={line}>
              <ProductText text={line} />
            </li>
          ))}
        </ul>
        <Field
          id={inputId}
          error={error}
          announce
          label={
            <span>
              Type <span className="font-semibold">{phrase}</span> to confirm
            </span>
          }
        >
          <TextInput
            name="confirmation"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
        <Button type="submit" variant="danger" loading={pending} disabled={typed !== phrase}>
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
      </form>
      <StepUpDialog stepUp={stepUp} />
    </>
  );
}
