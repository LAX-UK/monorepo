import type * as React from "react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";
import { Surface } from "./surface.js";

/** "Details" reads "details" inside a sentence; "LAX Account" and "VAT" keep their capitals. */
function inSentence(label: string): string {
  const [first, second] = label;
  if (!first || (second && second !== second.toLowerCase())) return label;
  return first.toLowerCase() + label.slice(1);
}

export type StepperNavProps = {
  onBack: () => void;
  onNext: () => void;
  /** Hides Back on the first step. */
  isFirst?: boolean;
  /** Names the next step: the button reads "Continue to {step}". */
  nextStepLabel?: string;
  backLabel?: string;
  /** Replaces Continue on the last step (a Submit button). */
  submit?: React.ReactNode;
  /** A status line above the buttons (autosave). */
  status?: React.ReactNode;
  pending?: boolean;
  /** Sticks to the bottom of the screen, above the keyboard and the home indicator. */
  sticky?: boolean;
  className?: string;
};

/** Back and Continue for a multi-step form, with an optional status line and final action. */
export function StepperNav({
  onBack,
  onNext,
  isFirst = false,
  nextStepLabel,
  backLabel = "Back",
  submit,
  status,
  pending = false,
  sticky = false,
  className,
}: StepperNavProps) {
  return (
    <div
      className={cn(
        sticky &&
          "sticky bottom-0 z-10 -mx-4 border-t border-lax-line bg-lax-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-lax-card sm:border",
        className,
      )}
    >
      {status ? <div className="mb-2">{status}</div> : null}
      <div className="flex items-center gap-3">
        {isFirst ? null : (
          <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={onBack}>
            {backLabel}
          </Button>
        )}
        <div className="flex flex-1 justify-end">
          {submit ?? (
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="flex-1 sm:flex-none"
              loading={pending}
              onClick={onNext}
            >
              {nextStepLabel ? `Continue to ${inSentence(nextStepLabel)}` : "Continue"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export type StepperContextProps = {
  /** One line on what this flow is ("Your draft is private until you submit it"). */
  children: React.ReactNode;
  /** A status under it ("Saved · 14:30"). Announced politely. */
  status?: string;
  statusTone?: "default" | "error";
  className?: string;
};

/** The note at the top of a flow: what it is, and an optional status such as autosave. */
export function StepperContext({
  children,
  status,
  statusTone = "default",
  className,
}: StepperContextProps) {
  return (
    <Surface variant="quiet" padding="sm" className={cn("border border-lax-line", className)}>
      <p className="text-lax-13 text-lax-muted">{children}</p>
      {status ? (
        <p
          aria-live="polite"
          className={cn(
            "mt-1.5 text-lax-12",
            statusTone === "error" ? "text-lax-danger-fg" : "text-lax-subtle",
          )}
        >
          {status}
        </p>
      ) : null}
    </Surface>
  );
}
