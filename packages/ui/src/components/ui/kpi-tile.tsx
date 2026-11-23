import type * as React from "react";
import { cn } from "../../lib/utils.js";
import { Sparkline } from "./sparkline.js";

export type KpiTileTone =
  | "primary"
  | "lot-orange"
  | "live-red"
  | "secondary"
  | "accent-brand"
  | "info"
  | "success"
  | "accent-gold"
  | "muted";

/** Semantic emphasis for dashboard KPI rows (v3). */
export type KpiTileSemanticTone = "default" | "emphasis" | "warning" | "danger";

export type KpiDeltaDirection = "up" | "down" | "flat";

export type KpiTileProps = {
  label: React.ReactNode;
  value: React.ReactNode;
  /** e.g. "+12%" or "▲ 3" */
  delta?: React.ReactNode;
  deltaTone?: "positive" | "negative" | "neutral";
  /** Structured delta — renders arrow + percent when `delta` is omitted */
  deltaDirection?: KpiDeltaDirection;
  deltaPercent?: string;
  /** e.g. "vs 7 days ago" */
  compareHint?: string;
  /** Short callout shown in corner when value is outside normal range */
  anomaly?: string;
  /** 0–1 series for optional sparkline */
  trend?: readonly number[];
  trendTone?: KpiTileTone;
  /** Optional slot below value (sparkline, link, custom trend UI). */
  trendSlot?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  /** Accent underline on value row */
  emphasize?: boolean;
  /** Dashboard hierarchy tone — hairline accent, no extra shadow on tile. */
  semanticTone?: KpiTileSemanticTone;
  /** Hover lift when tile is interactive */
  clickable?: boolean;
  /** Visual variant — `dashboard` matches admin dashboard KPI cards. */
  variant?: "default" | "dashboard";
  /**
   * `plain` (client pages) writes the label in sentence case and lets the label and a word value
   * such as "Approved" or "Payout setup" wrap instead of being cut with an ellipsis.
   */
  text?: "label" | "plain";
};

const deltaToneClass = {
  positive: "text-positive",
  negative: "text-negative",
  neutral: "text-neutral-delta",
} as const;

const deltaArrow: Record<KpiDeltaDirection, string> = {
  up: "↑",
  down: "↓",
  flat: "—",
};

const semanticToneClass: Record<KpiTileSemanticTone, string> = {
  default: "border-border-hairline bg-surface-container-lowest",
  emphasis: "border-primary/30 bg-primary-container/10",
  warning: "border-lot-orange/35 bg-lot-orange/5",
  danger: "border-live-red/35 bg-live-red/5",
};

function formatStructuredDelta(
  direction: KpiDeltaDirection,
  percent: string | undefined,
  tone: "positive" | "negative" | "neutral",
): React.ReactNode {
  const arrow = deltaArrow[direction];
  const text = percent ? `${arrow} ${percent}` : arrow;
  return (
    <span className={cn("font-label text-xs font-semibold tabular-nums", deltaToneClass[tone])}>
      {text}
    </span>
  );
}

const dashboardSemanticToneClass: Record<KpiTileSemanticTone, string> = {
  default: "border-shell-stroke bg-surface-container-lowest shadow-[var(--shadow-rest)]",
  emphasis: "border-info/30 bg-info-container/30 shadow-[var(--shadow-rest)]",
  warning: "border-lot-orange/35 bg-warning-container/40 shadow-[var(--shadow-rest)]",
  danger: "border-live-red/35 bg-danger-container/40 shadow-[var(--shadow-rest)]",
};

export function KpiTile({
  label,
  value,
  delta,
  deltaTone = "neutral",
  deltaDirection,
  deltaPercent,
  compareHint,
  anomaly,
  trend,
  trendTone = "primary",
  trendSlot,
  icon,
  className,
  emphasize,
  semanticTone = "default",
  clickable = false,
  variant = "default",
  text = "label",
}: KpiTileProps) {
  const plain = text === "plain";
  const resolvedDelta =
    delta ??
    (deltaDirection ? formatStructuredDelta(deltaDirection, deltaPercent, deltaTone) : null);

  const toneClass =
    variant === "dashboard"
      ? dashboardSemanticToneClass[semanticTone]
      : semanticToneClass[semanticTone];

  return (
    <div
      className={cn(
        "relative flex h-full min-w-0 flex-col overflow-hidden border p-4 transition-shadow motion-safe:duration-[var(--lax-motion-enter)] sm:p-5",
        variant === "dashboard" ? "rounded-shell-card" : "rounded-xl",
        // Plain tiles are only as tall as their content.
        !plain && (variant === "dashboard" ? "min-h-[7.75rem]" : "min-h-[8.5rem]"),
        toneClass,
        clickable &&
          "cursor-pointer hover:shadow-[var(--shadow-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
    >
      {anomaly ? (
        <span className="absolute right-3 top-3 max-w-[40%] truncate rounded-full bg-warning-container px-2 py-0.5 font-label text-[10px] font-semibold uppercase tracking-wide text-warning-on-surface">
          {anomaly}
        </span>
      ) : null}
      <KpiTileHeader label={label} icon={icon} variant={variant} plain={plain} />
      <KpiTileBody
        value={value}
        {...(emphasize !== undefined ? { emphasize } : {})}
        plain={plain}
        resolvedDelta={resolvedDelta}
        {...(compareHint !== undefined ? { compareHint } : {})}
        {...(trend !== undefined ? { trend } : {})}
        trendTone={trendTone}
        {...(trendSlot !== undefined ? { trendSlot } : {})}
      />
    </div>
  );
}

function KpiTileHeader({
  label,
  icon,
  variant = "default",
  plain = false,
}: {
  label: React.ReactNode;
  icon?: React.ReactNode;
  variant?: "default" | "dashboard";
  plain?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-2">
      <p
        className={cn(
          "min-w-0 font-label text-on-surface-variant",
          plain ? "break-words" : "truncate",
          variant === "dashboard" || plain
            ? "text-sm font-normal normal-case tracking-normal"
            : "text-xs font-normal uppercase tracking-widest text-secondary",
        )}
      >
        {label}
      </p>
      {icon ? <div className="shrink-0 text-primary [&_svg]:size-5">{icon}</div> : null}
    </div>
  );
}

function KpiTileBody({
  value,
  emphasize,
  resolvedDelta,
  compareHint,
  trend,
  trendTone,
  trendSlot,
  plain = false,
}: {
  plain?: boolean;
  value: React.ReactNode;
  emphasize?: boolean;
  resolvedDelta: React.ReactNode;
  compareHint?: string;
  trend?: readonly number[];
  trendTone: KpiTileTone;
  trendSlot?: React.ReactNode;
}) {
  const valueTitle = typeof value === "string" ? value : undefined;

  const hasTrendSlot = Boolean(trendSlot);
  const showSparkline = Boolean(trend && trend.length > 0);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", plain ? "mt-2" : "mt-3")}>
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <div className="min-w-0 max-w-full">
          <p
            className={cn(
              "font-headline text-xl font-bold tabular-nums text-on-surface sm:text-2xl",
              plain ? "break-words" : "truncate lg:text-[length:var(--text-display-kpi,2.25rem)]",
              emphasize && !plain && "border-b-2 border-primary pb-0.5",
            )}
            style={{ fontFeatureSettings: "var(--font-feature-tabular)" }}
            {...(valueTitle ? { title: valueTitle } : {})}
          >
            {value}
          </p>
        </div>
        {hasTrendSlot ? (
          <div className="shrink-0">{trendSlot}</div>
        ) : showSparkline && trend ? (
          <div className="h-7 w-[72px] shrink-0">
            <Sparkline values={trend} tone={trendTone} width={72} height={28} />
          </div>
        ) : null}
      </div>
      <div className={plain ? "pt-1 empty:hidden" : "mt-auto min-h-[2.75rem] pt-1"}>
        {resolvedDelta ? <div className="min-w-0 truncate">{resolvedDelta}</div> : null}
        {compareHint ? (
          <p className="line-clamp-2 font-body text-[10px] text-on-surface-variant">
            {compareHint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
