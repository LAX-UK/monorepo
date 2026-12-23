"use client";

import { StepUpDialogShell } from "@/components/auth/step-up/step-up-dialog-shell";
import { AUTH_ERROR_MESSAGES } from "@/lib/auth/auth-error-code";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";
import { useRef } from "react";

export function SetupPasswordPromptDialog({
  open,
  onCancel,
}: {
  open: boolean;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <StepUpDialogShell
      open={open}
      onOpenChange={(o) => !o && onCancel()}
      title="Add a password first"
      description={
        <>
          {AUTH_ERROR_MESSAGES.credential_required} You signed in with Google or Apple — set a
          password in security settings to use this action.
        </>
      }
      initialFocusRef={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <ButtonLink variant="primary" href="/settings?tab=security#password-setup" Link={Link}>
            Set up a password
          </ButtonLink>
        </>
      }
    />
  );
}
