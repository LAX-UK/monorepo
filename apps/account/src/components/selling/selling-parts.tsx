import { CARD, CARD_PADDING } from "@/components/account-ui";
import { formatMinorUnits } from "@/lib/format-money";
import { cn } from "@auction/ui";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
export type SellingStatusTone = "success" | "info" | "warning" | "neutral" | "danger";

/**
 * Filled badges in Account's status colours. Text sits on the matching container in its
 * darkest readable colour, so every tone clears 4.5:1 in light and dark.
 */
const STATUS_TONE: Record<SellingStatusTone, string> = {
  success: "bg-success-container text-on-success-container",
  info: "bg-info-container text-on-surface",
  warning: "bg-warning-container text-on-surface",
  neutral: "bg-surface-container-high text-on-surface-variant",
  danger: "bg-error-container text-on-error-container",
};

/** A state in words, as a filled badge in one shape across the Selling pages. */
export function SellingStatus({
  label,
  tone,
  className,
}: {
  label: string;
  tone: SellingStatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs leading-5 font-medium whitespace-nowrap",
        STATUS_TONE[tone],
        className,
      )}
    >
      {label}
    </span>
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
      className={cn(CARD, CARD_PADDING, "grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4")}
    >
      {children}
    </dl>
  );
}
