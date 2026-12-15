"use client";

import { SaleroomDisplayBidFeed } from "@/features/saleroom/components/display/saleroom-display-bid-feed";
import { SaleroomDisplayClock } from "@/features/saleroom/components/display/saleroom-display-clock";
import { SaleroomDisplayNextLotCard } from "@/features/saleroom/components/display/saleroom-display-next-lot";
import { SaleroomDisplayStandby } from "@/features/saleroom/components/display/saleroom-display-standby";
import {
  type DisplayBoardVM,
  type DisplayLastHammer,
  formatDisplayEstimate,
} from "@/features/saleroom/lib/display-bid-ticks";
import {
  type DisplayBoardSessionStatus,
  displaySessionStatusPresentation,
} from "@/features/saleroom/lib/display-session-status-presentation";
import { PLATFORM_DEFAULT_CURRENCY } from "@/lib/money/currency";
import { formatMoney } from "@/lib/ui/format";

import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { PLACEHOLDER_LABELS } from "@auction/ui/components/media-placeholder-labels";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import { Skeleton } from "@auction/ui/lax/skeleton";
import type { ReactNode } from "react";

type Props = DisplayBoardVM;

function DisplaySessionStatusBadge({ status }: { status: DisplayBoardSessionStatus }) {
  const presentation = displaySessionStatusPresentation(status);
  return (
    <span
      className={`rounded-full border px-4 py-1 text-sm font-semibold ${presentation.className}`}
    >
      {presentation.label}
    </span>
  );
}

function LotProgressChip({
  saleProgress,
}: {
  saleProgress: DisplayBoardVM["snapshot"]["saleProgress"];
}) {
  if (!saleProgress) {
    return null;
  }
  return (
    <span className="rounded-full border border-lax-line-strong bg-lax-hover px-4 py-1 text-sm font-medium text-lax-muted">
      Lot {saleProgress.position} of {saleProgress.total}
    </span>
  );
}

function LotImage({ imageUrl, title }: { imageUrl: string | null; title: string }) {
  const { failed, ref, onError } = useImageFailed(imageUrl);

  if (!imageUrl || failed) {
    return <MediaPlaceholder tone="dark" label={PLACEHOLDER_LABELS.roomDisplay} title={title} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={imageUrl}
      alt={title}
      className="h-full w-full object-cover"
      onError={onError}
    />
  );
}

export function SaleroomDisplayBoard({
  snapshot,
  connectionStatus,
  recentBids,
  priceFlash,
  leaderLabel,
  nextRequiredBid,
  nextRequiredBidCurrency,
}: Props) {
  const lot = snapshot.currentLot;
  const betweenLots = snapshot.sessionStatus === "live" && !snapshot.currentLotId;
  const lotTransitioning =
    snapshot.sessionStatus === "live" && Boolean(snapshot.currentLotId) && !lot;
  const showFeed = Boolean(lot && snapshot.sessionStatus === "live");
  const showNextLot =
    snapshot.sessionStatus === "live" &&
    snapshot.nextLot != null &&
    !betweenLots &&
    !lotTransitioning;
  const estimateLabel = lot ? formatDisplayEstimate(lot.estimate) : null;

  return (
    <div data-lax-scheme="dark" className="flex min-h-dvh flex-col bg-lax-canvas text-lax-fg">
      <header className="flex items-start justify-between gap-6 px-8 py-6">
        <div>
          <p className="text-sm text-lax-subtle">Saleroom display</p>
          <h1 className="text-2xl font-medium md:text-3xl">{snapshot.saleTitle}</h1>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-3">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <LotProgressChip saleProgress={snapshot.saleProgress} />
            <DisplaySessionStatusBadge status={snapshot.sessionStatus} />
            {connectionStatus !== "connected" ? (
              <span className="text-xs text-lax-warning-fg">Reconnecting…</span>
            ) : null}
          </div>
          <SaleroomDisplayClock
            sessionStartedAt={snapshot.sessionStartedAt}
            sessionStatus={snapshot.sessionStatus}
          />
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-8 pb-12">
        {betweenLots ? (
          <SaleroomDisplayStandby
            saleId={snapshot.saleId}
            saleTitle={snapshot.saleTitle}
            coverImageUrl={snapshot.saleCoverImageUrl}
            headline="Between lots"
            subline={
              snapshot.nextLot
                ? `Up next — Lot ${snapshot.nextLot.lotNumber}: ${snapshot.nextLot.title}`
                : "Stand by for the next lot"
            }
          />
        ) : lotTransitioning ? (
          <div className="text-center">
            <p className="text-5xl font-light tracking-tight text-lax-fg">Next lot</p>
            <div aria-busy="true" className="mt-4 flex justify-center">
              <Skeleton className="h-7 w-32" />
            </div>
            {snapshot.nextLot ? (
              <div className="mx-auto mt-10 max-w-md">
                <SaleroomDisplayNextLotCard nextLot={snapshot.nextLot} />
              </div>
            ) : null}
          </div>
        ) : lot ? (
          <div className="grid w-full max-w-7xl grid-cols-1 items-start gap-10 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-lax-surface shadow-2xl ring-1 ring-lax-line">
                <LotImage imageUrl={lot.imageUrl ?? null} title={lot.title} />
              </div>
              {showNextLot && snapshot.nextLot ? (
                <SaleroomDisplayNextLotCard nextLot={snapshot.nextLot} variant="compact" />
              ) : null}
            </div>
            <div className="space-y-6">
              <p className="text-lg text-lax-subtle">Lot {lot.lotNumber}</p>
              <h2 className="line-clamp-3 text-4xl font-semibold leading-tight md:text-5xl">
                {lot.title}
              </h2>
              {estimateLabel ? (
                <p className="text-lg text-lax-muted">Estimate {estimateLabel}</p>
              ) : null}
              <div>
                <p className="text-sm text-lax-subtle">Current bid</p>
                <p
                  aria-live="polite"
                  aria-atomic="true"
                  className={`text-6xl font-bold tabular-nums tracking-tight md:text-7xl ${priceFlash ? "motion-safe:animate-[bidPriceBump_0.45s_ease-out]" : ""}`}
                >
                  {formatMoney(lot.currentPrice, nextRequiredBidCurrency)}
                </p>
                {nextRequiredBid ? (
                  <p className="mt-2 text-lg text-lax-subtle">
                    Next bid{" "}
                    <span className="font-semibold tabular-nums text-lax-muted">
                      {formatMoney(nextRequiredBid, nextRequiredBidCurrency)}
                    </span>
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-8 text-lg text-lax-muted">
                <Stat label="Bids" value={String(lot.bidCount)} />
                {leaderLabel ? <Stat label="Leading" value={leaderLabel} /> : null}
              </div>
              {showFeed ? (
                <SaleroomDisplayBidFeed
                  recentBids={recentBids}
                  leaderPaddleNumber={lot.leaderPaddleNumber}
                  bidCount={lot.bidCount}
                  bidCurrency={nextRequiredBidCurrency}
                />
              ) : null}
            </div>
          </div>
        ) : (
          <SaleroomDisplayStandby
            saleId={snapshot.saleId}
            saleTitle={snapshot.saleTitle}
            coverImageUrl={snapshot.saleCoverImageUrl}
            headline="Awaiting session"
            subline="The saleroom will appear here when live"
          />
        )}
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-lax-subtle">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export type OverlayKind = "fair_warning" | "sold" | "passed" | "announcement" | "idle";

type OverlayProps = {
  overlay: { kind: "fair_warning" | "announcement"; message?: string } | null;
  flash: "sold" | "passed" | null;
  betweenLots: boolean;
  lastHammer: DisplayLastHammer | null;
  priceCurrency?: string;
};

const overlayRenderers: Record<OverlayKind, (props: OverlayProps) => ReactNode> = {
  fair_warning: (props) =>
    props.overlay?.kind === "fair_warning" ? (
      <div
        data-lax-scheme="dark"
        className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-lax-warning-bg backdrop-blur-sm"
      >
        <p className="animate-pulse text-6xl font-black text-lax-warning-fg md:text-8xl">
          Fair warning
        </p>
      </div>
    ) : null,
  announcement: (props) =>
    props.overlay?.kind === "announcement" ? (
      <div
        data-lax-scheme="dark"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 bg-lax-surface/90 px-8 py-6 text-center"
      >
        <p className="text-2xl font-medium text-lax-fg md:text-3xl">
          {props.overlay.message ?? "Announcement"}
        </p>
      </div>
    ) : null,
  sold: (props) =>
    props.flash === "sold" ? (
      <div
        data-lax-scheme="dark"
        className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-lax-success-dot/30 backdrop-blur-[2px]"
      >
        <p className="text-7xl font-black text-lax-fg md:text-9xl">Sold</p>
        {props.lastHammer ? (
          <div className="mt-8 text-center">
            <p className="text-4xl font-bold tabular-nums text-lax-fg md:text-5xl">
              {formatMoney(
                props.lastHammer.price,
                props.priceCurrency ?? PLATFORM_DEFAULT_CURRENCY,
              )}
            </p>
            {props.lastHammer.paddleLabel ? (
              <p className="mt-3 text-xl text-lax-fg">{props.lastHammer.paddleLabel}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null,
  passed: (props) =>
    props.flash === "passed" ? (
      <div
        data-lax-scheme="dark"
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-lax-line-strong/50"
      >
        <p className="text-6xl font-black text-lax-fg md:text-8xl">Passed</p>
      </div>
    ) : null,
  idle: (props) =>
    props.betweenLots ? (
      <div
        data-lax-scheme="dark"
        className="pointer-events-none fixed bottom-8 left-1/2 z-30 -translate-x-1/2 rounded-full bg-lax-pressed px-6 py-2 text-sm text-lax-muted"
      >
        Between lots
      </div>
    ) : null,
};

export function SaleroomDisplayOverlay({
  overlay,
  flash,
  betweenLots,
  lastHammer,
  priceCurrency = PLATFORM_DEFAULT_CURRENCY,
}: OverlayProps) {
  return (
    <>
      {overlayRenderers.fair_warning({ overlay, flash, betweenLots, lastHammer, priceCurrency })}
      {overlayRenderers.announcement({ overlay, flash, betweenLots, lastHammer, priceCurrency })}
      {overlayRenderers.sold({ overlay, flash, betweenLots, lastHammer, priceCurrency })}
      {overlayRenderers.passed({ overlay, flash, betweenLots, lastHammer, priceCurrency })}
      {overlayRenderers.idle({ overlay, flash, betweenLots, lastHammer, priceCurrency })}
    </>
  );
}
