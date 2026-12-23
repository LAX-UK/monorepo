"use client";

import { ExportShellClient } from "@/components/exports/export-shell-client";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import type { ReactNode } from "react";

/**
 * The export tray for Bid admin. A staff export of personal data needs a recent sign-in, so
 * `step_up_required` opens the kit "Confirm it's you" dialog instead of an error toast.
 */
export function AdminExportShellClient({ children }: { children: ReactNode }) {
  const stepUp = useAdminStepUp();
  return (
    <ExportShellClient
      onStepUpRequired={(code) => stepUp.handle(code, "export this data")}
      extra={stepUp.dialog}
    >
      {children}
    </ExportShellClient>
  );
}
