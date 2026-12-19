import { Check } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { ProgressBar } from "./progress-bar.js";

export type StepperStep = {
  id: string;
  label: string;
  /** A short per-step hint, e.g. "~2 min". Shown in the progress line for the current step. */
  hint?: string;
};

type StepState = "done" | "current" | "upcoming";

/** The state of one step: `completedStepIds` wins over position when it is given. */
function stepState(
  step: StepperStep,
  index: number,
  currentIndex: number,
  completedStepIds: readonly string[] | undefined,
): StepState {
  if (index === currentIndex) return "current";
  const done = completedStepIds ? completedStepIds.includes(step.id) : index < currentIndex;
  return done ? "done" : "upcoming";
}

export type StepperProps = {
  steps: readonly StepperStep[];
  /** The step the person is on (0-based), or -1 when none has started. */
  currentIndex: number;
  /** The furthest step that can be jumped to. Defaults to every step. */
  maxReachableIndex?: number;
  /** Marks steps done by id, in place of "every step before the current one". */
  completedStepIds?: readonly string[];
  /** Makes each reachable step a button. Without it the steps are plain text. */
  onStepClick?: (index: number) => void;
  /** Blocks every jump (while a step is being validated). */
  navigationDisabled?: boolean;
  /** Names the navigation landmark. */
  label?: string;
  className?: string;
};

const MARKER: Record<StepState, string> = {
  done: "bg-lax-ink text-lax-on-ink",
  current: "border-2 border-lax-ink bg-lax-surface text-lax-fg",
  upcoming: "border border-lax-line-strong bg-lax-sunken text-lax-muted",
};

function StepBody({
  step,
  index,
  state,
}: {
  step: StepperStep;
  index: number;
  state: StepState;
}) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-lax-12 font-semibold tabular-nums",
          MARKER[state],
        )}
      >
        {state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
      </span>
      <span
        className={cn(
          "min-w-0 text-lax-14",
          state === "current" ? "font-semibold text-lax-fg" : "text-lax-muted",
        )}
      >
        {step.label}
        {state === "done" ? <span className="sr-only"> (completed)</span> : null}
      </span>
    </>
  );
}

/**
 * The steps of a flow as a numbered list: across at 40rem and wider, stacked below. The current
 * step is `aria-current="step"`; finished steps show a check. With `onStepClick` every step up to
 * `maxReachableIndex` is a button, so a person can go back to a step they have done. It is a
 * sequence, not tabs: use `Tabs` for peer content.
 */
export function Stepper({
  steps,
  currentIndex,
  maxReachableIndex,
  completedStepIds,
  onStepClick,
  navigationDisabled = false,
  label = "Steps",
  className,
}: StepperProps) {
  const reachableMax = maxReachableIndex ?? steps.length - 1;
  return (
    <nav aria-label={label} className={className}>
      <ol className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-y-2">
        {steps.map((step, index) => {
          const state = stepState(step, index, currentIndex, completedStepIds);
          const reachable = index <= reachableMax && !navigationDisabled;
          const current = state === "current" ? "step" : undefined;
          return (
            <li key={step.id} className="flex min-w-0 items-center">
              {onStepClick ? (
                <button
                  type="button"
                  aria-current={current}
                  aria-disabled={reachable ? undefined : true}
                  onClick={() => {
                    if (reachable) onStepClick(index);
                  }}
                  className="lax-focus lax-target flex min-h-lax-control-md min-w-0 items-center gap-2 rounded-lax-control px-2 text-left hover:bg-lax-hover aria-disabled:pointer-events-none aria-disabled:opacity-60"
                >
                  <StepBody step={step} index={index} state={state} />
                </button>
              ) : (
                <span
                  aria-current={current}
                  className="flex min-h-lax-control-md min-w-0 items-center gap-2 px-2"
                >
                  <StepBody step={step} index={index} state={state} />
                </span>
              )}
              {index < steps.length - 1 ? (
                <span
                  aria-hidden
                  className="mx-1 hidden h-px w-6 shrink-0 bg-lax-line-strong sm:block"
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export type StepperProgressProps = {
  steps: readonly StepperStep[];
  currentIndex: number;
  /** Shows "Up next: {label}" under the step line. */
  showUpNext?: boolean;
  /** Page actions in the step line ("Save and finish later", a step-list trigger). */
  actions?: React.ReactNode;
  /** Keeps the actions beside the step text on a phone too, instead of wrapping below it. */
  inlineActions?: boolean;
  /** Hides the bar, where a numbered `Stepper` next to it already shows the position. */
  hideBar?: boolean;
  /** Names the group (it is not a navigation landmark). */
  label?: string;
  className?: string;
};

/**
 * Where the person is in a long flow, compactly: "Step 2 of 5 · Photos", an optional "Up next",
 * and a thin bar. The bar starts with the first step already counted, so a flow never opens on an
 * empty bar. The text carries the meaning; the bar is decoration.
 */
export function StepperProgress({
  steps,
  currentIndex,
  showUpNext = false,
  actions,
  inlineActions = false,
  hideBar = false,
  label = "Progress",
  className,
}: StepperProgressProps) {
  const count = steps.length;
  const notStarted = currentIndex < 0;
  const current = steps[currentIndex];
  const next = steps[currentIndex + 1];
  const base = count > 0 ? 100 / count : 0;
  // Not started is an empty bar; once started the first step already counts.
  const percent = notStarted ? 0 : count > 0 ? base + (currentIndex / count) * (100 - base) : 0;
  const text = notStarted
    ? `Not started · ${count} ${count === 1 ? "step" : "steps"}`
    : `Step ${currentIndex + 1} of ${count}${current ? ` · ${current.label}` : ""}${
        current?.hint ? ` · ${current.hint}` : ""
      }`;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this is status text, and a navigation landmark would be wrong
    <div role="group" aria-label={label} className={className}>
      {/* On a phone the actions wrap below the step text (unless `inlineActions`); from `sm` they sit beside it. */}
      <div
        className={cn(
          "flex gap-1 sm:flex-row sm:items-center sm:gap-3",
          inlineActions ? "flex-row items-center gap-3" : "flex-col",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="text-lax-13 font-medium text-lax-muted">{text}</p>
          {showUpNext && next ? (
            <p className="truncate text-lax-12 text-lax-subtle">Up next: {next.label}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:shrink-0">{actions}</div>
        ) : null}
      </div>
      {hideBar ? null : <ProgressBar percent={percent} className="mt-2 h-1 bg-lax-line" />}
    </div>
  );
}
