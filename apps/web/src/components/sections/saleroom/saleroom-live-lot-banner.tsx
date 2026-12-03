"use client";

import { useSaleroomLive } from "@/lib/context/saleroom-live-provider";
import {
  isSaleroomSessionActive,
  isSaleroomSessionLive,
} from "@/lib/saleroom/public-session-status";
import {
  type SaleroomLotRef,
  countSaleroomLotProgress,
  saleroomLiveNoLotCaption,
  saleroomPausedCaption,
  saleroomRoomBannerParts,
} from "@/lib/saleroom/saleroom-mobile-chrome";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";

export type { SaleroomLotRef, SaleroomLiveLotRef } from "@/lib/saleroom/saleroom-mobile-chrome";

type Props = {
  lots: SaleroomLotRef[];
  /** When set, banner only shows if viewed lot differs from on-block lot. */
  viewedLotId?: string | null;
  className?: string;
};

const BANNER_CLASS = "border-b border-lax-line-subtle bg-lax-sunken px-4 py-3 font-lax";
const ROW_CLASS =
  "mx-auto flex max-w-[var(--container-max,1440px)] flex-wrap items-center justify-between gap-x-4 gap-y-2";
const TEXT_CLASS = "m-0 min-w-0 text-lax-14 leading-5 text-lax-fg";

function Banner({ className, children }: { className: string | undefined; children: ReactNode }) {
  return (
    <div className={cn(BANNER_CLASS, className)}>
      <div className={ROW_CLASS}>{children}</div>
    </div>
  );
}

/**
 * The banner above a sale's lots while its room is live: the neutral "Live now" badge, where the
 * room is and a plain link to the lot on the block. Online, hybrid and in-room sales share it.
 */
export function SaleroomLiveLotBanner({ lots, viewedLotId = null, className }: Props) {
  const live = useSaleroomLive();
  if (!live || !isSaleroomSessionActive(live.status)) return null;

  const onBlockLot =
    live.currentLotId != null ? lots.find((l) => l.id === live.currentLotId) : null;

  if (viewedLotId != null && live.currentLotId === viewedLotId) return null;
  if (viewedLotId != null && !onBlockLot) return null;

  const { completedLots, totalLots } = countSaleroomLotProgress(lots);

  if (live.status === "paused") {
    const paused = saleroomPausedCaption(onBlockLot ?? null);
    return (
      <Banner className={className}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <StatusBadge tone="warning">Paused</StatusBadge>
          <p className={TEXT_CLASS}>
            <span className="font-medium">{paused.headline}</span>
            {paused.detail ? <span className="text-lax-muted"> · {paused.detail}</span> : null}
          </p>
        </div>
      </Banner>
    );
  }

  if (!isSaleroomSessionLive(live.status)) return null;

  if (!onBlockLot && live.currentLotId == null) {
    return (
      <Banner className={className}>
        <p className={cn(TEXT_CLASS, "text-lax-muted")}>
          {saleroomLiveNoLotCaption(completedLots, totalLots)}
        </p>
      </Banner>
    );
  }

  if (!onBlockLot) return null;

  const words = saleroomRoomBannerParts(onBlockLot, totalLots);
  return (
    <Banner className={className}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <StatusBadge tone="neutral" live shape="dot">
          Live now
        </StatusBadge>
        <p className={TEXT_CLASS}>
          {words.lead} <b className="font-semibold">{words.title}</b>
        </p>
      </div>
      <TextLink href={onBlockLot.href} Link={Link} className="shrink-0 text-lax-14">
        {words.viewLabel}
      </TextLink>
    </Banner>
  );
}
