"use client";

import { CountdownFadeSlot } from "@/components/marketing/countdown-fade-slot";
import { MarketingStickyBidBar } from "@/components/marketing/marketing-sticky-bid-bar";
import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { SaleroomMobileSummaryBar } from "@/components/marketing/saleroom-mobile-summary-bar";
import { AddSaleToCalendarButton } from "@/components/sections/saleroom/sale-visit-actions";
import { useSalePhoneBarVisible } from "@/hooks/use-sale-phone-bar-visible";
import type { AtgSalePill } from "@/lib/catalog/atg-public-copy";
import { useSaleroomLive } from "@/lib/context/saleroom-live-provider";
import {
  type SaleCatalogueLiveInput,
  useSaleCatalogueLive,
} from "@/lib/marketing/saleroom/sale-catalogue-live.client";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import type { SalePrimaryViewerAction } from "@/lib/sale/sale-primary-viewer-action";
import { useActiveSaleCountdownEndIso } from "@/lib/sale/use-active-sale-countdown-end-iso";
import { formatOpenLotsLabel } from "@/lib/saleroom/open-lots-label";
import {
  type SaleroomLotRef,
  resolveSaleroomMobileSummaryBarMode,
  withLiveLotStatuses,
} from "@/lib/saleroom/saleroom-mobile-chrome";
import { closingChipText, opensLine } from "@/lib/time/opens-line";
import { useCountdownTick } from "@/lib/time/use-clock";
import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import type { Sale, SaleDeliveryMode } from "@auction/types";
import { Countdown } from "@auction/ui/components/countdown";
import { Button } from "@auction/ui/lax/button";
import Link from "next/link";

/** When a sale opens, by the time rule: the date beyond a week, then days, hours and minutes. */
function OpensText({ start }: { start: Date }) {
  const nowMs = useCountdownTick([start.getTime()], { surface: "card" });
  const line =
    nowMs != null
      ? opensLine(start, new Date(nowMs))
      : { label: "Opens", value: formatWhen(start, LONDON_TIME_ZONE, new Date()) };
  return (
    <p className="m-0 text-lax-13 leading-5 text-lax-fg">
      <span className="text-lax-muted">{line.label} </span>
      <span className="font-semibold tabular-nums" suppressHydrationWarning>
        {line.value}
      </span>
    </p>
  );
}

type Props = {
  /** Bidding start instant. Required so we can render an "Opens in" countdown for upcoming sales. */
  start: Date;
  /** Bidding end instant. Used for "Closes in" countdown when live. */
  end: Date;
  /** Sale lifecycle — drives the label/CTA switch. */
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  saleTitle: string;
  deliveryMode?: SaleDeliveryMode;
  /** Optional live lots count — when present and live, surfaces a "{n} open lots" caption. */
  liveLotsCount?: number;
  /** External directions URL for onsite sales. */
  directionsUrl?: string | null;
  /** Live stream URL when sale is active. */
  streamUrl?: string | null;
  /** Full sale object for onsite calendar download. */
  sale?: Sale;
  locationLine?: string;
  /** Hybrid saleroom lot refs for on-block bottom bar CTA. */
  saleroomLotRefs?: readonly SaleroomLotRef[];
  /** The catalogue's live read: the refs' statuses are placeholders until it answers. */
  catalogueLive?: SaleCatalogueLiveInput | null;
  /** When false (staff viewers), suppress bid CTAs in the saleroom modes. Defaults to true. */
  canParticipate?: boolean;
  /**
   * The hero's primary action for this person (`salePrimaryViewerAction`), so the bar offers
   * exactly what the hero did. Absent or null: nothing to ask, and the bar offers the lots.
   */
  primaryAction?: SalePrimaryViewerAction | null;
  /** An ATG-run sale whose lots are closing or closed: its pill, in place of "Live sale". */
  statePill?: AtgSalePill | undefined;
  /** A sale run on ATG: no LAX clock and no live count here; those are on ATG. */
  external?: boolean;
};

export function SaleMobileSummaryBar({
  start,
  end,
  status,
  saleTitle,
  deliveryMode = "online",
  liveLotsCount,
  directionsUrl,
  streamUrl,
  sale,
  locationLine = "",
  saleroomLotRefs = [],
  catalogueLive = null,
  canParticipate = true,
  primaryAction = null,
  statePill,
  external = false,
}: Props) {
  const noLaxClock = external || Boolean(statePill);
  const saleroomLive = useSaleroomLive();
  const heroActionsScrolledOut = useSalePhoneBarVisible();
  const reactiveLiveEndIso = useActiveSaleCountdownEndIso({
    status,
    endTime: end,
    deliveryMode,
    ...(status === "active" ? { initialEndIso: end.toISOString() } : {}),
  });
  const liveCards = useSaleCatalogueLive(catalogueLive);
  const saleroomMode =
    status === "active" && deliveryMode === "hybrid" && saleroomLotRefs.length > 0 && saleroomLive
      ? resolveSaleroomMobileSummaryBarMode(
          saleroomLive.status,
          saleroomLive.currentLotId,
          withLiveLotStatuses(saleroomLotRefs, liveCards, saleroomLive.endedLotPatches),
        )
      : null;

  // The hero's own actions are on screen first; the bar takes over once they scroll out. A sale
  // with no such row (ended, or handled elsewhere) has nothing to wait for, so its bar shows at once.
  if (!heroActionsScrolledOut) return null;

  if (status === "ended" || status === "cancelled" || status === "voided") {
    return (
      <MarketingStickyBidBar>
        <div className="min-w-0 flex flex-col gap-1">
          <SaleLifecycleBadge status={status} />
          <span className="sr-only">{saleTitle}</span>
        </div>
        <Button variant="secondary" size="lg" asChild>
          <Link href="#catalog">{status === "cancelled" ? "View lots" : "View results"}</Link>
        </Button>
      </MarketingStickyBidBar>
    );
  }

  if (saleroomMode?.kind === "on_block" || saleroomMode?.kind === "paused") {
    return (
      <SaleroomMobileSummaryBar
        mode={saleroomMode}
        saleTitle={saleTitle}
        canParticipate={canParticipate}
      />
    );
  }

  const isUpcoming = status === "scheduled" || status === "draft";
  const target = isUpcoming ? start : end;
  const kicker = isUpcoming ? "Opens in" : "Live sale";
  const isOnsite = !saleAllowsWebBidding(deliveryMode);

  const showCountdown =
    isUpcoming || deliveryMode === "online" || (status === "active" && reactiveLiveEndIso != null);

  const renderCta = () => {
    if (isOnsite) {
      if (!isUpcoming && streamUrl) {
        return (
          <Button variant="primary" size="lg" asChild>
            <a href={streamUrl} target="_blank" rel="noopener noreferrer">
              <span
                aria-hidden
                className="lax-live-dot-pulse inline-block size-2 shrink-0 rounded-full bg-lax-live-dot"
              />
              Watch live
            </a>
          </Button>
        );
      }
      if (isUpcoming && sale) {
        return (
          <AddSaleToCalendarButton
            sale={sale}
            lotTitle={sale.title}
            locationLine={locationLine}
            className="shrink-0"
          />
        );
      }
      if (directionsUrl) {
        return (
          <Button variant="primary" size="lg" asChild>
            <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
              Get directions
            </a>
          </Button>
        );
      }
      return (
        <Button variant="primary" size="lg" asChild>
          <Link href="#plan-visit">Plan visit</Link>
        </Button>
      );
    }

    if (primaryAction) {
      return (
        <Button variant="primary" size="lg" asChild>
          <a href={primaryAction.href}>{primaryAction.label}</a>
        </Button>
      );
    }
    return (
      <Button variant="primary" size="lg" asChild>
        <Link href="#catalog">View lots</Link>
      </Button>
    );
  };

  return (
    <MarketingStickyBidBar>
      <div className="min-w-0 flex flex-col gap-1">
        <SaleLifecycleBadge
          status={isUpcoming ? "scheduled" : "active"}
          {...(isUpcoming ? { opensAt: start } : { label: kicker })}
          pill={statePill}
        />
        <span className="sr-only">{saleTitle}</span>
        {isUpcoming && !noLaxClock ? <OpensText start={start} /> : null}
        <CountdownFadeSlot visible={showCountdown && !isUpcoming && !noLaxClock}>
          {showCountdown && !isUpcoming && !noLaxClock ? (
            <Countdown
              end={target}
              format={closingChipText}
              announce={isUpcoming || deliveryMode === "online"}
              className="font-lax text-lax-13 font-semibold text-lax-fg tabular-nums"
            />
          ) : null}
        </CountdownFadeSlot>
        {saleroomMode?.kind === "live_no_lot" ? (
          <p className="m-0 text-lax-13 leading-5 text-lax-muted">
            Saleroom live · {saleroomMode.progressLabel}
          </p>
        ) : !isUpcoming && !noLaxClock && typeof liveLotsCount === "number" && liveLotsCount > 0 ? (
          <p className="m-0 text-lax-13 leading-5 text-lax-muted">
            {formatOpenLotsLabel(liveLotsCount)}
          </p>
        ) : null}
      </div>
      {renderCta()}
    </MarketingStickyBidBar>
  );
}
