"use client";

import type { BuyerSourceOfFundsView } from "@/lib/data/http/compliance.server";
import {
  computeBuyerSofUploadCompletion,
  resolveBuyerSofNextStep,
} from "@/lib/data/view-models/buyer-sof.vm";
import { Surface } from "@auction/ui/components/surface";
import { cn } from "@auction/ui/lib/utils";

type Step = {
  id: string;
  label: string;
  state: "complete" | "current" | "upcoming";
};

function buildSteps(view: BuyerSourceOfFundsView): Step[] {
  if (view.decisionOutcome === "approved" || view.decisionOutcome === "rejected") {
    return [
      {
        id: "outcome",
        label: view.decisionOutcome === "approved" ? "Verified" : "Outcome",
        state: "complete",
      },
    ];
  }

  const submitted = view.documentsSubmitted;
  const requested = view.documentsRequested;
  const completion = computeBuyerSofUploadCompletion(view);
  const hasUploads = completion.uploadedCount > 0;

  const steps: Step[] = [
    {
      id: "opened",
      label: "Case opened",
      state: requested || submitted || hasUploads ? "complete" : "current",
    },
    {
      id: "requested",
      label: "Documents requested",
      state: requested ? "complete" : "upcoming",
    },
    {
      id: "upload",
      label: "Upload documents",
      state: !requested
        ? "upcoming"
        : submitted
          ? "complete"
          : completion.allUploaded
            ? "complete"
            : "current",
    },
    {
      id: "submitted",
      label: "Submitted for review",
      state: submitted ? "complete" : completion.allUploaded ? "current" : "upcoming",
    },
    {
      id: "decision",
      label: "Compliance decision",
      state: submitted ? "current" : "upcoming",
    },
  ];

  return steps;
}

type Props = {
  view: BuyerSourceOfFundsView;
};

export function SofProgressStepper({ view }: Props) {
  const steps = buildSteps(view);
  const nextStep = resolveBuyerSofNextStep(view);
  const completion = computeBuyerSofUploadCompletion(view);

  if (steps.length === 1) return null;

  return (
    <Surface variant="quiet" padding="md" className="space-y-3">
      <div>
        <h2 className="font-headline text-sm font-semibold text-lax-fg">Verification progress</h2>
        <p className="mt-1 font-body text-sm text-lax-muted">{nextStep.body}</p>
        {view.documentsRequested && !view.documentsSubmitted && completion.requiredCount > 0 ? (
          <p className="mt-1 font-body text-xs text-lax-muted">
            {completion.uploadedCount} of {completion.requiredCount} documents uploaded
          </p>
        ) : null}
      </div>
      <nav aria-label="Verification progress" className="overflow-x-auto">
        <ol className="flex min-w-max items-center gap-2">
          {steps.map((step, index) => (
            <li
              key={step.id}
              className="flex items-center gap-2"
              aria-current={step.state === "current" ? "step" : undefined}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full font-label text-lax-2xs font-semibold",
                    step.state === "complete" && "bg-lax-ink text-lax-on-ink",
                    step.state === "current" && "border-2 border-lax-ink text-lax-ink",
                    step.state === "upcoming" && "border border-lax-line text-lax-muted",
                  )}
                  aria-hidden
                >
                  {step.state === "complete" ? "✓" : index + 1}
                </span>
                <span
                  className={cn(
                    "font-body text-xs",
                    step.state === "current" ? "font-medium text-lax-fg" : "text-lax-muted",
                  )}
                >
                  {step.label}
                </span>
              </div>
              {index < steps.length - 1 ? (
                <span className="h-px w-6 bg-lax-line" aria-hidden />
              ) : null}
            </li>
          ))}
        </ol>
      </nav>
    </Surface>
  );
}
