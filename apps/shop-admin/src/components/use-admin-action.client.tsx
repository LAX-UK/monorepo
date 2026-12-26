"use client";

import {
  clearStepUpReauth,
  recentStepUpReauth,
  startStepUpReauth,
} from "@/components/step-up-reauth.client";
import { useAdminMutation } from "@/components/use-admin-mutation";
import type { AdminMutationResult } from "@/server/application/admin-mutation-result";
import { Notice, useStaffStepUp } from "@auction/staff-ui";
import { usePathname } from "next/navigation";
import { useCallback } from "react";

/**
 * An admin action run from a dialog or a panel. Success is a passing toast and a data refresh.
 * A request that needs a recent sign-in opens the kit's "Confirm it's you" dialog, which sends
 * the person to sign in afresh and back to this page; any other failure stays in `error`, a
 * danger notice to place in the dialog, until the next attempt.
 *
 * If the server still asks for a fresh sign-in soon after one, the dialog says "We could not
 * confirm your sign-in" instead of sending them round again. `keepDraft` runs just before the
 * person leaves, so a form can keep what was typed for when they come back, and `returnSearch` names the query
 * to come back to when it is not the page's own (a dialog that a link opens).
 */
export function useAdminAction(
  options: { keepDraft?: () => void; returnSearch?: () => string } = {},
) {
  const mutation = useAdminMutation();
  const pathname = usePathname();
  const { keepDraft, returnSearch } = options;
  const stepUp = useStaffStepUp({
    onReauthenticate: () => {
      keepDraft?.();
      startStepUpReauth(pathname, returnSearch?.());
    },
    alreadyReauthenticated: recentStepUpReauth,
  });

  const run = useCallback(
    async <T = unknown>(
      action: () => Promise<AdminMutationResult<T>>,
      /** A message, or one made from what the server answered (who sent the invoice). */
      successMessage: string | ((data: T) => string),
      /** What needs a fresh sign-in, as a verb phrase: "mark £85.00 paid". */
      stepUpAction?: string,
    ) => {
      let failure: string | null = null;
      const ok = await mutation.run(async () => {
        const result = await action();
        failure = result.ok ? null : result.kind;
        return result;
      }, successMessage);
      if (ok && stepUpAction) clearStepUpReauth();
      stepUp.handle(failure, stepUpAction);
      return ok;
    },
    [mutation.run, stepUp.handle],
  );

  const error =
    mutation.message && !mutation.stepUpRequired ? (
      <Notice tone="danger" alert title={mutation.message} />
    ) : null;

  return {
    run,
    pending: mutation.pending,
    /** The failure message, for a caller that shows it against a field instead of in `error`. */
    message: mutation.message,
    idempotencyKey: mutation.idempotencyKey,
    error,
    stepUpDialog: stepUp.dialog,
  };
}

export type AdminAction = ReturnType<typeof useAdminAction>;
