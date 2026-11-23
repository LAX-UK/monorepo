"use client";

import { Notice, StaffButton } from "@auction/staff-ui";
import { type ReactNode, useCallback, useState } from "react";

/** An action that did not go through: what failed, the API's reason, and how to try again. */
export type ActionFailure = {
  /** What failed, in the past tense: "Blue Interior was not archived". */
  title: string;
  message: string;
  /** Runs the action again from the notice. */
  retry?: () => void;
};

/**
 * Keeps a failed one-step action (no dialog of its own, such as an overflow menu item) on the page
 * in a danger Notice beside the work it concerns, instead of a toast that disappears. The notice
 * stays until the next attempt or until it succeeds.
 */
export function useActionFailureNotice(): {
  notice: ReactNode;
  fail: (failure: ActionFailure) => void;
  clear: () => void;
} {
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const clear = useCallback(() => setFailure(null), []);
  const fail = useCallback((next: ActionFailure) => setFailure(next), []);

  const retry = failure?.retry;
  const notice = failure ? (
    <Notice
      tone="danger"
      alert
      title={failure.title}
      {...(retry
        ? {
            actions: (
              <StaffButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFailure(null);
                  retry();
                }}
              >
                Try again
              </StaffButton>
            ),
          }
        : {})}
    >
      {failure.message}
    </Notice>
  ) : null;

  return { notice, fail, clear };
}
