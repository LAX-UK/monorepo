"use client";

import { CountdownFadeSlot } from "@/components/marketing/countdown-fade-slot";
import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { SaleCalendarCountdown } from "@/components/sections/sales/sale-calendar-countdown";
import { useOverlayTone } from "@/components/ui/overlay-tone-context";
import type { AtgSalePill } from "@/lib/catalog/atg-public-copy";
import { useActiveSaleCountdownEndIso } from "@/lib/sale/use-active-sale-countdown-end-iso";
import { overlayPillClasses, overlayToneProps } from "@/lib/ui/overlay-tone-classes";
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
  const tone = useOverlayTone("bottomLeft");
  const reactiveEndIso = useActiveSaleCountdownEndIso({
    status,
    endTime: endTime ?? countdownEndIso ?? "",
    ...(deliveryMode != null ? { deliveryMode } : {}),
    ...(countdownEndIso != null ? { initialEndIso: countdownEndIso } : {}),
  });
  const showTimer = reactiveEndIso != null && !pill;

  return (
    <div
      className={cn(
        overlayPillClasses(tone),
        "absolute bottom-3 left-3 flex min-h-8 items-center gap-1 rounded px-2",
        className,
      )}
      {...overlayToneProps(tone)}
      aria-label={pill ? pill.label : showTimer ? "Live auction, time remaining" : "Live auction"}
    >
      {/* The badge dot is `bg-current`, so the overlay colour reaches it through `text-*`;
          painting every inner span would fill the label too and hide the word. */}
      <SaleLifecycleBadge
        status="active"
        {...(pill ? { pill } : {})}
        className="border-transparent bg-transparent px-0 py-0 ring-0 text-[color:var(--overlay-fg)]"
      />
      <CountdownFadeSlot visible={showTimer}>
        {showTimer ? (
          <SaleCalendarCountdown
            endIso={reactiveEndIso}
            className="text-[color:var(--overlay-fg)]"
          />
        ) : null}
      </CountdownFadeSlot>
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
