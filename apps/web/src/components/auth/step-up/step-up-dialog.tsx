"use client";

import { StepUpDialogShell } from "@/components/auth/step-up/step-up-dialog-shell";
import {
  type IStepUpCoordinator,
  buildHostedReauthHref,
} from "@/lib/auth/step-up/use-step-up-coordinator";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { useRef } from "react";
import { SetupPasswordPromptDialog } from "./setup-password-prompt-dialog";

export function StepUpDialog({ coordinator }: { coordinator: IStepUpCoordinator }) {
  const { state, cancel } = coordinator;
  const cancelRef = useRef<HTMLButtonElement>(null);

  if (state.mode === "password") {
    return (
      <StepUpDialogShell
        open
        onOpenChange={(o) => !o && cancel()}
        title="Confirm with your password"
        description={state.error ?? "Sign in again with your password to continue."}
        initialFocusRef={cancelRef}
        footer={
          <>
            <Button ref={cancelRef} type="button" variant="secondary" onClick={cancel}>
              Cancel
            </Button>
            <ButtonLink variant="primary" href={buildHostedReauthHref()}>
              Sign in again
            </ButtonLink>
          </>
        }
      />
    );
  }

  return <SetupPasswordPromptDialog open={state.mode === "no_credential"} onCancel={cancel} />;
}
