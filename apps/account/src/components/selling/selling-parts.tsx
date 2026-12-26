import { CARD, CARD_PADDING } from "@/components/account-ui";
import { formatMinorUnits } from "@/lib/format-money";
import { cn } from "@auction/ui";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import {
  StatusBadge,
  type StatusBadgeShape,
  type StatusBadgeTone,
} from "@auction/ui/lax/status-badge";
import { Children } from "react";
/** Account never draws the pulsing live dot, so the `live` tone is not offered. */
export type SellingStatusTone = Exclude<StatusBadgeTone, "live">;

/** A state in words, as the kit status badge in one shape across the Selling pages. */
export function SellingStatus({
  label,
  tone,
  shape,
  className,
}: {
  label: string;
  tone: SellingStatusTone;
  /** The cue; omitted, the kit draws the tone's default. */
  shape?: StatusBadgeShape;
  className?: string;
}) {
  return (
    <StatusBadge tone={tone} {...(shape ? { shape } : {})} {...(className ? { className } : {})}>
      {label}
    </StatusBadge>
  );
}

/** Shop records seller money in pounds. */
export const formatPence = (pence: number) => formatMinorUnits(pence, "GBP");

/** Table rows in a card, with hairline dividers and the card's own side padding. */
export const ROW = "border-b border-border-hairline hover:bg-transparent";
export const EDGE = "px-3 first:pl-4 last:pr-4 sm:first:pl-6 sm:last:pr-6";
export const CELL = `${EDGE} py-3`;

/** Money in a column: right-aligned with figures of one width, so amounts line up. */
export const MONEY = "text-right tabular-nums whitespace-nowrap";

export { SellingTabs } from "./selling-tabs.client";

/**
 * Shown in place of a section Shop could not answer for. Retry reloads the page, which works
 * without client JavaScript, and nothing else on the page is hidden by it.
 */
export function SellingLoadError({
  title,
  retryHref,
  description = "lax shop didn't answer in time. Nothing has changed; please try again in a moment.",
}: {
  title: string;
  retryHref: string;
  /** What went wrong, in one or two sentences. Defaults to lax shop not answering. */
  description?: string;
}) {
  return (
    <Notice
      tone="warning"
      title={title}
      titleAs="h2"
      actions={
        <ButtonLink href={retryHref} variant="secondary">
          Try again
        </ButtonLink>
      }
    >
      {description}
    </Notice>
  );
}

/** A figure with its label, as in the totals above a list. */
export function SellingStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-sm text-on-surface-variant">{label}</dt>
      <dd className="font-headline text-2xl font-semibold tabular-nums text-on-surface">{value}</dd>
      {hint ? <dd className="text-xs text-on-surface-variant">{hint}</dd> : null}
    </div>
  );
}

export function SellingStats({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <dl
      aria-label={label}
      className={cn(
        CARD,
        CARD_PADDING,
        "grid grid-cols-2 gap-x-6 gap-y-5",
        Children.toArray(children).length > 4 ? "md:grid-cols-5" : "md:grid-cols-4",
      )}
    >
      {children}
    </dl>
  );
}
