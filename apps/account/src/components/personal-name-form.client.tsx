"use client";

import { CARD } from "@/components/account-ui";
import { ProductText } from "@/components/product-name";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { renameAccountAction } from "@/server/application/account-identity-actions.server";
import { Button, ErrorSummary, Field, TextInput, useFormErrors } from "@auction/ui/lax";
import { Notice, NoticeLive } from "@auction/ui/lax/notice-live";
import { useRaisedRef } from "@auction/ui/lax/raised";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type FormState =
  | { kind: "idle" }
  | { kind: "saved"; message: string }
  | { kind: "error"; message: string };

type PersonalNameFormProps = {
  /** The person's name now; null when they have not set one. */
  initialName: string | null;
  maxLength: number;
  /** The products the name is shared with here, as a phrase: "lax bid and lax shop". */
  products: string;
  /** Where to come back to after a fresh sign-in, which renaming may require. */
  returnTo: string;
};

/**
 * Editable name (Personal details). Saving needs a recent sign-in; when the issuer says it is
 * too old the person confirms it's them and the name is saved again.
 */
export function PersonalNameForm({
  initialName,
  maxLength,
  returnTo,
  products,
}: PersonalNameFormProps) {
  const raise = useRaisedRef<HTMLDivElement>();
  const inputId = useId();
  const [value, setValue] = useState(initialName ?? "");
  const [state, setState] = useState<FormState>({ kind: "idle" });
  const [pending, startTransition] = useTransition();
  const stepUp = useStepUp({ returnTo });
  // One field: its message shows under it only; the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });
  const router = useRouter();
  const trimmed = value.trim();
  const unchanged = trimmed === (initialName ?? "");

  function save() {
    if (!trimmed) {
      setState({ kind: "error", message: "Enter your name." });
      return;
    }
    startTransition(async () => {
      const result = await renameAccountAction(trimmed);
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "change_name", retry: save });
        return;
      }
      if (result.status === "ok") {
        setValue(trimmed);
        setState({ kind: "saved", message: result.message });
        router.refresh();
        return;
      }
      setState({ kind: "error", message: result.message });
    });
  }

  return (
    <>
      <form
        className={`flex flex-col gap-4 ${CARD} p-4 sm:p-6`}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        noValidate
      >
        <ErrorSummary
          errors={summaryOf(
            state.kind === "error" ? [{ fieldId: inputId, message: state.message }] : [],
          )}
        />
        <Field
          id={inputId}
          label="Name"
          description={<ProductText text={`Your name is shared with ${products}.`} />}
          error={state.kind === "error" ? state.message : null}
          announce
        >
          <TextInput
            name="name"
            autoComplete="name"
            maxLength={maxLength}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (state.kind !== "idle") setState({ kind: "idle" });
            }}
          />
        </Field>
        <NoticeLive>
          {state.kind === "saved" ? (
            <Notice inLiveRegion ref={raise} tone="success" title={state.message} />
          ) : null}
        </NoticeLive>
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          disabled={unchanged}
          className="self-start"
        >
          {pending ? "Saving…" : "Save name"}
        </Button>
      </form>
      <StepUpDialog stepUp={stepUp} />
    </>
  );
}
