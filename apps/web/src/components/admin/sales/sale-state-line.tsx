import type { SaleSegment, SaleSegmentTone } from "@/lib/admin/sales/sale-state-line";
import { Fragment } from "react";

const TONE_CLASS: Record<SaleSegmentTone, string> = {
  default: "",
  muted: "",
  warning: "text-staff-warning-fg",
  danger: "text-staff-danger-fg",
};

/** Segments on one line, a middle dot between them. */
export function SaleSegments({ segments }: { segments: readonly SaleSegment[] }) {
  return (
    <>
      {segments.map((segment, index) => {
        const visibility = segment.hideAtLg ? "lg:hidden" : undefined;
        return (
          <Fragment key={segment.text}>
            {index > 0 ? (
              <span aria-hidden className={visibility}>
                {" · "}
              </span>
            ) : null}
            <span className={[TONE_CLASS[segment.tone], visibility].filter(Boolean).join(" ")}>
              {segment.text}
            </span>
          </Fragment>
        );
      })}
    </>
  );
}
