"use client";

import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  countdownTiles,
  formatCountdownAnnounce,
  formatCountdownAriaLabel,
  formatCountdownSpoken,
} from "@/lib/format-countdown";
import {
  type CountdownTone,
  countdownTone,
  countdownToneClass,
} from "@/lib/presenters/countdown-tone";
import { liveUrgencyPulseClass } from "@/lib/presenters/status-presentation";
import { useActiveSaleCountdownEndIso } from "@/lib/sale/use-active-sale-countdown-end-iso";
import { opensLine } from "@/lib/time/opens-line";
import { useCountdownTick } from "@/lib/time/use-clock";
import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import { type SaleCloseSpec, saleCloseLine } from "@auction/domain";
import { LabelCaps } from "@auction/ui/components/typography";
import { cn } from "@auction/ui/lib/utils";
import { isSaleroomDeliveryMode, toDisplayDate } from "@auction/validators";
import { useEffect, useMemo, useState } from "react";

type Props = {
  /** e.g. "Closes in" or "Opens in". */
  label: string;
  endIso: string;
  showLiveDot?: boolean;
  /** Muted line below chips (e.g. "Ends · 14 Jun 2026, 18:00"). */
  secondaryLine?: string | null;
  className?: string;
  status?: string;
  /**
   * How the sale words its close: the zone it quotes, how it is delivered, whether its room is
   * running. `firstCloseAt` is replaced by the end this panel follows.
   */
  closeSpec: SaleCloseSpec;
  endTime?: Date | string;
};

function formatOpensAriaLabel(ms: number): string {
  if (ms <= 0) return "Sale has opened";
  return `Opens in ${formatCountdownSpoken(ms)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function segmentDigitClass(tone: CountdownTone, ended: boolean): string {
  if (ended) return "text-on-surface-variant";
  return countdownToneClass(tone);
}

type SegmentChipProps = {
  value: number;
  unit: string;
  tone: CountdownTone;
  ended: boolean;
  placeholder?: boolean;
};

function SegmentChip({ value, unit, tone, ended, placeholder }: SegmentChipProps) {
  return (
    <div className="rounded-lg border border-outline-variant/15 bg-surface-container-low/50 px-2 py-2 backdrop-blur-sm">
      <p
        className={cn(
          "text-2xl font-bold tabular-nums",
          segmentDigitClass(tone, ended),
          tone === "final" && !ended && !placeholder && liveUrgencyPulseClass,
        )}
      >
        {placeholder ? "\u00A0" : pad2(value)}
      </p>
      <p className="text-xs font-body text-on-surface-variant">{unit}</p>
    </div>
  );
}

/** Segmented marketing countdown (the two largest units; seconds only in the final hour) with urgency styling. */
export function MarketingCountdownPanel({
  label,
  endIso,
  showLiveDot = false,
  secondaryLine,
  className,
  status,
  closeSpec,
  endTime,
}: Props) {
  const { deliveryMode, zone } = closeSpec;
  const reduced = useReducedMotion();
  const isActiveSaleroomCountdown =
    status === "active" && deliveryMode != null && isSaleroomDeliveryMode(deliveryMode);

  const reactiveEndIso = useActiveSaleCountdownEndIso({
    status: status ?? "active",
    endTime: endTime ?? endIso,
    deliveryMode,
    initialEndIso: endIso,
  });

  const effectiveEndIso = isActiveSaleroomCountdown ? reactiveEndIso : endIso;

  const endMs = useMemo(() => {
    if (effectiveEndIso == null) return Number.NaN;
    const d = toDisplayDate(effectiveEndIso);
    return Number.isNaN(d.getTime()) ? Number.NaN : d.getTime();
  }, [effectiveEndIso]);

  const nowMs = useCountdownTick([endMs], { surface: "saleHero" });

  const msLeft = useMemo(() => {
    if (nowMs == null || !Number.isFinite(endMs)) return null;
    return Math.max(0, endMs - nowMs);
  }, [nowMs, endMs]);

  const ended = msLeft === 0 && nowMs != null;
  // An active sale past its first close is not over: other lots may still be closing. The close
  // rule words it ("Lots closing now"); only an opening or a past sale reads as ended.
  const closing =
    showLiveDot && nowMs != null && Number.isFinite(endMs)
      ? saleCloseLine({ ...closeSpec, firstCloseAt: new Date(endMs), now: new Date(nowMs) })
      : null;
  const closeIsWords = closing != null && closing.kind !== "countdown";
  const tiles = countdownTiles(msLeft ?? 0);
  const tone: CountdownTone = msLeft != null ? countdownTone(msLeft) : "calm";

  const ariaLabel =
    msLeft == null
      ? label
      : showLiveDot
        ? formatCountdownAriaLabel(msLeft)
        : formatOpensAriaLabel(msLeft);

  const secondsRemaining = msLeft != null ? Math.floor(msLeft / 1000) : null;
  const bucket = secondsRemaining != null ? formatCountdownAnnounce(secondsRemaining * 1000) : "";
  const [liveMessage, setLiveMessage] = useState("");
  useEffect(() => {
    if (secondsRemaining == null || ended) return;
    // Past the first close an active sale is not announced as ended; the line itself says so.
    if (secondsRemaining <= 0 && showLiveDot) return;
    const msg = secondsRemaining <= 0 ? "Sale ended" : `${label}: ${bucket}`;
    setLiveMessage((prev) => (prev === msg ? prev : msg));
  }, [bucket, ended, label, secondsRemaining, showLiveDot]);

  const placeholder = msLeft == null && !ended;

  if (isActiveSaleroomCountdown && effectiveEndIso == null) {
    return null;
  }

  // Something that has not opened, or a close told in words (a date beyond a week, "Lots closing
  // now", "In the room now"), is a line, not ticking segments. Before the clock is known the date
  // is always true.
  if (
    (!showLiveDot || closeIsWords) &&
    (!ended || closeIsWords) &&
    Number.isFinite(endMs) &&
    effectiveEndIso != null
  ) {
    const target = new Date(endMs);
    // Until the clock is known, only the date is certain: the server draws "Opens <date>", never
    // "Opens in <date>".
    const line =
      nowMs == null
        ? { label: "Opens", value: formatWhen(target, zone, new Date()) }
        : closing
          ? { label: "", value: closing.text }
          : opensLine(target, new Date(nowMs), "Opens", zone);
    return (
      <div className={cn("text-left", className)}>
        <p className="font-body text-base text-on-surface">
          {line.label ? <span className="text-on-surface-variant">{line.label} </span> : null}
          <time
            dateTime={effectiveEndIso}
            aria-label={`${line.label} ${line.value}`.trim()}
            className="font-semibold tabular-nums"
            suppressHydrationWarning
          >
            {line.value}
          </time>
        </p>
        {secondaryLine ? (
          <p className="mt-2 font-body text-xs text-on-surface-variant">{secondaryLine}</p>
        ) : null}
      </div>
    );
  }

  if (reduced && Number.isFinite(endMs) && effectiveEndIso != null) {
    const formatted = formatWhen(toDisplayDate(effectiveEndIso), zone, new Date());
    return (
      <div className={cn("text-left", className)}>
        <LabelCaps className="inline-flex items-center gap-2 text-on-surface-variant">
          {showLiveDot ? (
            <span
              aria-hidden
              className="lax-live-dot-pulse inline-block size-2 shrink-0 rounded-full bg-lax-live-dot"
            />
          ) : null}
          {label}
        </LabelCaps>
        <time
          dateTime={effectiveEndIso}
          className="mt-2 block font-headline text-lg font-semibold tabular-nums text-on-surface"
          suppressHydrationWarning
        >
          {formatted}
        </time>
        {secondaryLine ? (
          <p className="mt-2 font-body text-xs text-on-surface-variant">{secondaryLine}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("text-left", className)}>
      <LabelCaps className="inline-flex items-center gap-2 text-on-surface-variant">
        {showLiveDot ? (
          <span
            aria-hidden
            className="lax-live-dot-pulse inline-block size-2 shrink-0 rounded-full bg-lax-live-dot"
          />
        ) : null}
        {label}
      </LabelCaps>

      {ended ? (
        <p className="mt-3 font-body text-sm text-on-surface-variant">This sale has ended</p>
      ) : (
        <>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {liveMessage}
          </span>
          <time dateTime={effectiveEndIso} className="mt-3 block" suppressHydrationWarning>
            <span className="sr-only">{ariaLabel}</span>
            <div className="grid max-w-[11rem] grid-cols-2 gap-2" aria-hidden>
              {tiles.map((tile) => (
                <SegmentChip
                  key={tile.unit}
                  value={tile.value}
                  unit={tile.unit}
                  tone={tone}
                  ended={ended}
                  placeholder={placeholder}
                />
              ))}
            </div>
          </time>
        </>
      )}

      {secondaryLine && !ended ? (
        <p className="mt-3 font-body text-xs text-on-surface-variant">{secondaryLine}</p>
      ) : null}
    </div>
  );
}

/** Format a secondary line for hero countdown panels. */
export function formatCountdownSecondaryLine(
  prefix: string,
  iso: string | null | undefined,
): string | null {
  if (!iso) return null;
  const d = toDisplayDate(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${prefix} ${formatWhen(d, LONDON_TIME_ZONE, new Date())}`;
}
