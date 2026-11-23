"use client";

import { signInAgainHref } from "@/components/use-admin-mutation";
import { Notice, StepUpNotice } from "@auction/staff-ui";
import { usePathname } from "next/navigation";

/**
 * A failed save, kept on screen until the next attempt. `stepUp` when it needs a recent sign-in,
 * with what was being done as a verb phrase ("save the product") when known.
 */
export type ActionFailure = { text: string; stepUp?: boolean; action?: string };

/**
 * A failed save above an editor's form. One that needs a recent sign-in is the kit's "Confirm
 * it's you" notice, which sends the person to sign in again and back to this page; any other
 * failure is a danger notice with what went wrong.
 */
export function ActionFailureNotice({ failure }: { failure: ActionFailure | null }) {
  const pathname = usePathname();
  if (!failure) return null;
  if (failure.stepUp) {
    return (
      <StepUpNotice
        {...(failure.action ? { action: failure.action } : {})}
        onReauthenticate={() => window.location.assign(signInAgainHref(pathname))}
      />
    );
  }
  return <Notice tone="danger" alert title={failure.text} />;
}
