"use client";

import type { SaleSegment, SaleSegmentTone } from "@/lib/admin/sales/sale-state-line";
import { StaffTooltip } from "@auction/staff-ui";
import { Fragment, useId } from "react";

export const TONE_CLASS: Record<SaleSegmentTone, string> = {
  default: "",
  muted: "",
  warning: "text-staff-warning-fg",
  danger: "text-staff-danger-fg",
};

const MOMENT = /([A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}(?: \d{4})?, \d{2}:\d{2} [A-Z]{3})/;

/** Text with each date and time kept whole, so a zone never wraps alone onto the next line. */
export function withWholeMoments(text: string) {
  return text.split(MOMENT).map((part, index) =>
    index % 2 === 1 ? (
      <span key={part} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** A segment that explains itself: a tooltip on hover, and the same sentence read by screen readers. */
function ExplainedSegment({ segment, className }: { segment: SaleSegment; className: string }) {
  const hintId = useId();
  return (
    <>
      <StaffTooltip label={segment.hint ?? ""} multiline>
        <span className={className} aria-describedby={hintId}>
          {withWholeMoments(segment.text)}
        </span>
      </StaffTooltip>
      <span id={hintId} className="sr-only">
        {segment.hint}
      </span>
    </>
  );
}

/** Segments on one line, a middle dot between them. */
export function SaleSegments({ segments }: { segments: readonly SaleSegment[] }) {
  return (
    <>
      {segments.map((segment, index) => {
        const visibility = segment.hideAtLg ? "lg:hidden" : undefined;
        const className = [TONE_CLASS[segment.tone], visibility].filter(Boolean).join(" ");
        return (
          <Fragment key={segment.text}>
            {index > 0 ? (
              <span aria-hidden className={visibility}>
                {" · "}
              </span>
            ) : null}
            {segment.hint ? (
              <ExplainedSegment segment={segment} className={className} />
            ) : (
              <span className={className}>{withWholeMoments(segment.text)}</span>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
