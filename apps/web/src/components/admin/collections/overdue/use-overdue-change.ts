"use client";

import type { OverdueActionResult } from "@/lib/actions/admin/admin-collection-overdue";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import type { StaffOverdueLots } from "@auction/types";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";

/** A change the API refused, as the dialog shows it. */
export type OverdueFailure = {
  message: string;
  code: string | undefined;
  /** The fields at fault, by the name the API gave them. */
  issues: { field: string; message: string }[];
};

export type OverdueRun =
  | { ok: true; lots: StaffOverdueLots }
  | { ok: false; failure: OverdueFailure | null };

const issuesOf = (value: unknown): OverdueFailure["issues"] =>
  Array.isArray(value)
    ? value.filter(
        (issue): issue is { field: string; message: string } =>
          typeof issue?.field === "string" && typeof issue?.message === "string",
      )
    : [];

/**
 * One extension or waiver. A second press while the first is in flight does nothing, so it is
 * never sent twice. A stale sign-in opens "Confirm it's you" (render `stepUpDialog`) (`failure: null`); any other
 * refusal comes back with its sentence and the fields at fault.
 */
export function useOverdueChange() {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const run = useCallback(
    async (
      send: () => Promise<OverdueActionResult>,
      /** What the step-up dialog names, as a verb phrase. */
      stepUpAction?: string,
    ): Promise<OverdueRun> => {
      if (inFlight.current) return { ok: false, failure: null };
      inFlight.current = true;
      setBusy(true);
      try {
        const result = await send();
        if (result.ok) {
          router.refresh();
          return result.data ? { ok: true, lots: result.data } : { ok: false, failure: null };
        }
        if (stepUp.handle(result, stepUpAction)) return { ok: false, failure: null };
        return {
          ok: false,
          failure: {
            message: result.error,
            code: result.errorCode,
            issues: issuesOf(result.meta?.issues),
          },
        };
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [router, stepUp.handle],
  );

  return { busy, run, stepUpDialog: stepUp.dialog };
}
