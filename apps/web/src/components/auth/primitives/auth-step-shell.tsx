"use client";

import { useFocusOnMount } from "@auction/ui/hooks/use-focus-on-mount";
import { StepperProgress } from "@auction/ui/lax/stepper";
import type { StepperStep } from "@auction/ui/lax/stepper";
import type { ReactNode } from "react";

export type AuthStepShellProps = {
  wizardSteps?: readonly StepperStep[];
  currentStepIndex?: number;
  title: string;
  visuallyHiddenTitle?: boolean;
  children: ReactNode;
};

/** Shared auth wizard panel: optional progress, focus-managed heading, step body. */
export function AuthStepShell({
  wizardSteps,
  currentStepIndex = 0,
  title,
  visuallyHiddenTitle = false,
  children,
}: AuthStepShellProps) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();

  return (
    <div className="flex flex-col gap-10">
      {wizardSteps ? <StepperProgress steps={wizardSteps} currentIndex={currentStepIndex} /> : null}
      <h2
        ref={headingRef}
        tabIndex={-1}
        className={
          visuallyHiddenTitle
            ? "sr-only outline-none"
            : "font-label text-sm font-medium text-on-surface outline-none"
        }
      >
        {title}
      </h2>
      {children}
    </div>
  );
}
