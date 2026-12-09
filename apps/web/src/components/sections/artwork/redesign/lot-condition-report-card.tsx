"use client";

import { preloadConditionReportRequestForm } from "@/components/sections/artwork/redesign/condition-report-request-form.lazy";
import { LotConditionReportStatePanel } from "@/components/sections/artwork/redesign/lot-condition-report-state-panel";
import type { ConditionReportCardState } from "@/lib/condition-report/derive-condition-report-card-state";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import type { ConditionReportRequestFormValues } from "@auction/validators";
import { ChevronDown, FileSearch, X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

function CardShell({
  tone,
  children,
  className,
}: {
  tone: "primary" | "neutral";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    primary: "border-primary/35 bg-primary-container/15 ring-primary/25",
    neutral: "border-outline-variant/40 bg-surface-container-high/60 ring-outline-variant/20",
  };
  return (
    <div
      className={cn("rounded-lg border px-4 py-3 font-body text-sm ring-1", tones[tone], className)}
    >
      {children}
    </div>
  );
}

/** Starts fetching the request form when its panel's trigger is approached or focused. */
function warmRequestForm() {
  preloadConditionReportRequestForm().catch(() => {});
}

export function LotConditionReportRestoreLink({ onRestore }: { onRestore: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onRestore}
      className="underline underline-offset-4"
    >
      Show condition report
    </Button>
  );
}

function headerSummary(state: ConditionReportCardState): string {
  switch (state.kind) {
    case "published":
      return "Condition report available";
    case "notSignedIn":
      return "Sign in to request a report";
    case "emailVerificationRequired":
      return "Verify email to request";
    case "kycRequired":
      return "Verify identity to request";
    default:
      return "Request a specialist condition report";
  }
}

/**
 * States where hiding the report makes sense. A sign-in prompt is not one: there is nothing to
 * put away, and the visitor gets the report back by signing in.
 */
const HIDEABLE_STATES: ReadonlySet<ConditionReportCardState["kind"]> = new Set([
  "published",
  "emailVerificationRequired",
  "kycRequired",
  "canRequest",
  "submitting",
  "submitError",
]);

export function LotConditionReportCard({
  state,
  onSubmitRequest,
  onHide,
  onRestore,
  isDismissed,
}: {
  state: ConditionReportCardState;
  onSubmitRequest: (values: ConditionReportRequestFormValues) => Promise<boolean>;
  onHide: () => void;
  onRestore: () => void;
  isDismissed: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  // Only these states show the request form, so only these fetch it.
  const offersRequestForm =
    state.kind === "canRequest" || state.kind === "submitting" || state.kind === "submitError";

  const canHide = HIDEABLE_STATES.has(state.kind);

  if (isDismissed && canHide) {
    return <LotConditionReportRestoreLink onRestore={onRestore} />;
  }

  const shellTone = state.kind === "published" ? "primary" : "neutral";

  return (
    <CardShell tone={shellTone} className="space-y-0 p-0 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <FileSearch className="size-4 shrink-0 text-primary" aria-hidden />
        <Button
          type="button"
          variant="ghost"
          className="flex min-w-0 flex-1 items-center gap-2 text-left font-body text-on-surface"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((e) => !e)}
          onPointerEnter={offersRequestForm ? warmRequestForm : undefined}
          onFocus={offersRequestForm ? warmRequestForm : undefined}
        >
          <span className="min-w-0 flex-1">{headerSummary(state)}</span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-on-surface-variant transition-transform",
              expanded && "rotate-180",
            )}
            aria-hidden
          />
        </Button>
        {canHide ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-md"
            onClick={onHide}
            className="shrink-0 p-1 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            aria-label="Hide condition report for this lot"
          >
            <X className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>

      {expanded ? (
        <div id={panelId} className="space-y-3 border-t border-outline-variant/30 px-4 pb-4 pt-3">
          <LotConditionReportStatePanel
            state={state}
            onSubmitRequest={onSubmitRequest}
            apiErrorMessage={state.kind === "submitError" ? state.message : null}
          />
        </div>
      ) : null}
    </CardShell>
  );
}
