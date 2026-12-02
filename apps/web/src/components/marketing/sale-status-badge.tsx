"use client";

import { CountdownFadeSlot } from "@/components/marketing/countdown-fade-slot";
import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { SaleCalendarCountdown } from "@/components/sections/sales/sale-calendar-countdown";
import type { AtgSalePill } from "@/lib/catalog/atg-public-copy";
import { useActiveSaleCountdownEndIso } from "@/lib/sale/use-active-sale-countdown-end-iso";
import type { Sale } from "@auction/types";
import { cn } from "@auction/ui/lib/utils";

type SaleStatusBadgeProps = {
  countdownEndIso?: string;
  status?: string;
  deliveryMode?: Sale["deliveryMode"];
  endTime?: Date | string;
  /** An ATG-run sale whose lots are closing or closed: its own label, and no clock. */
  pill?: AtgSalePill;
  className?: string;
};

/** Live overlay on sale media — registry live badge + optional countdown until sale end. */
export function SaleStatusBadge({
  countdownEndIso,
  status = "active",
  deliveryMode,
  endTime,
  pill,
  className,
}: SaleStatusBadgeProps) {
  const reactiveEndIso = useActiveSaleCountdownEndIso({
    status,
    endTime: endTime ?? countdownEndIso ?? "",
    ...(deliveryMode != null ? { deliveryMode } : {}),
    ...(countdownEndIso != null ? { initialEndIso: countdownEndIso } : {}),
  });
  const showTimer = reactiveEndIso != null && !pill;
  const groupLabel = pill
    ? pill.label
    : showTimer
      ? "Live auction, time remaining"
      : "Live auction";

  return (
    // biome-ignore lint/a11y/useSemanticElements: the badge and its countdown read as one named group; <fieldset> is for form controls and <output> is a live region
    <div
      role="group"
      aria-label={groupLabel}
      className={cn("absolute bottom-3 left-3 flex", className)}
    >
      <SaleLifecycleBadge
        status="active"
        onImage
        {...(pill ? { pill } : {})}
        trailing={
          <CountdownFadeSlot visible={showTimer}>
            {showTimer ? (
              <SaleCalendarCountdown
                endIso={reactiveEndIso}
                className="ml-1 text-xs font-medium text-inherit"
              />
            ) : null}
          </CountdownFadeSlot>
        }
      />
    </div>
  );
}

type SaleScheduleBadgesProps = {
  isLive: boolean;
  startsSoon: boolean;
};

/** Inline live / scheduled pills for upcoming auction tiles (no media overlay). */
export function SaleScheduleBadges({ isLive, startsSoon }: SaleScheduleBadgesProps) {
  if (!isLive && !startsSoon) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {isLive ? <SaleLifecycleBadge status="active" /> : null}
      {startsSoon && !isLive ? <SaleLifecycleBadge status="scheduled" label="Starts soon" /> : null}
    </div>
  );
}
