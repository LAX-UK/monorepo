"use client";

import { useStaffStepUp } from "@auction/staff-ui";
import { recentReauthAttempt, redirectToHostedReauth } from "./use-step-up-coordinator";

/**
 * Bid admin's one way to answer `step_up_required` (FBK-7): the kit "Confirm it's you" dialog.
 * The person's work stays on the page; "Sign in again" sends them through hosted
 * re-authentication (`intent=reauth`, which asks the issuer for `prompt=login`, a fresh sign-in)
 * and back to this page to repeat the action. When a fresh sign-in ran in the last two minutes
 * and the API still asks, the dialog opens with the inline "We could not confirm your sign-in"
 * error instead of sending them round again.
 *
 * The API stays the authority: every action that may ask is in the API's dangerous-action
 * registry and checks the issuer's sign-in time itself. This only decides what the person sees.
 *
 * ```tsx
 * const stepUp = useAdminStepUp();
 * const result = await save();
 * if (!result.ok && !stepUp.handle(result, "change this role")) setFailure(result.error);
 * return <>{form}{stepUp.dialog}</>;
 * ```
 */
export function useAdminStepUp() {
  return useStaffStepUp({
    onReauthenticate: redirectToHostedReauth,
    alreadyReauthenticated: recentReauthAttempt,
  });
}
