import type { AtgSalePill } from "@/lib/catalog/atg-public-copy";
import { toPublicStatusBadgeProps } from "@/lib/presenters/public-status-badge";
import { resolveStatusPresentation } from "@/lib/presenters/status-presentation";
import { opensBadgeLabel } from "@/lib/time/opens-line";
import type { SaleStatus } from "@auction/types";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import type { ReactNode } from "react";

export type SaleLifecycleBadgeProps = {
  status: SaleStatus | string;
  /** Override registry label. */
  label?: string | undefined;
  /** When a scheduled sale opens: the badge then reads "Opens Tue 10 Nov". */
  opensAt?: Date | string | null | undefined;
  /** An ATG-run sale whose lots are closing or closed: its own label, in place of the status. */
  pill?: AtgSalePill | undefined;
  /** Drawn after the label inside the badge, such as a countdown. */
  trailing?: ReactNode;
  /** Opaque surface and hairline, for a badge over a picture. */
  onImage?: boolean;
  className?: string;
};

/**
 * Sale API status → registry label and tone → the public status badge. A sale that has not opened
 * is the neutral badge with the ring cue (not started), worded by when it opens.
 */
export function SaleLifecycleBadge({
  status,
  label,
  opensAt,
  pill,
  trailing,
  onImage = false,
  className,
}: SaleLifecycleBadgeProps) {
  if (pill) {
    return (
      <StatusBadge
        tone="neutral"
        onImage={onImage}
        {...(pill.dot ? { live: true } : {})}
        className={className}
      >
        {pill.label}
        {trailing}
      </StatusBadge>
    );
  }
  const presentation = resolveStatusPresentation("sale", status);
  if (status === "scheduled") {
    const opens = opensAt ? new Date(opensAt) : null;
    const words =
      label ??
      (opens && !Number.isNaN(opens.getTime()) ? opensBadgeLabel(opens, new Date()) : "Upcoming");
    return (
      <StatusBadge tone="neutral" shape="ring" onImage={onImage} className={className}>
        {words}
        {trailing}
      </StatusBadge>
    );
  }
  return (
    <StatusBadge
      {...toPublicStatusBadgeProps(presentation)}
      onImage={onImage}
      className={className}
    >
      {label ?? presentation.label}
      {trailing}
    </StatusBadge>
  );
}
