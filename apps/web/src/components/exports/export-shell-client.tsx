"use client";

import { ExportJobsProvider } from "@/components/exports/export-jobs-provider";
import { ExportTray } from "@/components/exports/export-tray";
import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** See `ExportJobsProvider`: Bid admin's step-up answer for a staff export. */
  onStepUpRequired?: (code: string | undefined) => boolean;
  /** Rendered beside the tray, e.g. Bid admin's "Confirm it's you" dialog. */
  extra?: ReactNode;
};

export function ExportShellClient({ children, onStepUpRequired, extra }: Props) {
  return (
    <ExportJobsProvider {...(onStepUpRequired ? { onStepUpRequired } : {})}>
      {children}
      <ExportTray />
      {extra}
    </ExportJobsProvider>
  );
}
