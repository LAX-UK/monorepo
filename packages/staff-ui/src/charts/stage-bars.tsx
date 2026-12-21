import { type LinkComponent, PlainLink } from "@auction/ui/lax";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { cn } from "../lib/cn.js";
import { formatCompactMoney, formatExactMoney } from "./metrics.js";

export type StageTone = "ink" | "subtle" | "warning";

export type StageRow = {
  id: string;
  /** "Invoiced", "Paid", "Unpaid". */
  label: string;
  /** Pence for money, a plain number for a count. */
  value: number;
  unit?: "pence" | "count";
  /** The list behind it. Every row is a 44px link. */
  href: string;
  /**
   * Whether this row is a part of the group's bar. A group's total ("Invoiced") is a row
   * without a segment; its parts ("Paid", "Unpaid") are the segments.
   */
  segment?: boolean;
  /** Ink first, then subtle. Amber is for failed payouts only, with a warning icon. */
  tone?: StageTone;
  /** What is wrong, in words, for a warning row: "2 payouts failed". */
  warning?: string;
  /**
   * The same in full when `warning` is shortened: it is the tooltip, and what a screen reader
   * hears in place of the short form.
   */
  warningExact?: string;
};

export type StageGroup = {
  id: string;
  /** "From buyers", "To sellers". */
  title: string;
  rows: readonly StageRow[];
};

const TONE: Record<StageTone, string> = {
  ink: "bg-staff-ink",
  subtle: "bg-staff-subtle",
  warning: "bg-staff-warning-dot",
};

function stageValue(row: StageRow): { text: string; exact: string } {
  if (row.unit === "count") {
    const text = new Intl.NumberFormat("en-GB").format(row.value);
    return { text, exact: text };
  }
  return { text: formatCompactMoney(row.value), exact: formatExactMoney(row.value) };
}

/** A group's rows as segments: parts of the whole, in order, ink then subtle unless told. */
function segmentsOf(group: StageGroup): Array<StageRow & { tone: StageTone }> {
  const parts = group.rows.filter((row) => row.segment !== false && row.value > 0);
  return parts.map((row, index) => ({
    ...row,
    tone: row.tone ?? (index === 0 ? "ink" : "subtle"),
  }));
}

/**
 * Money (or counts) moving through stages, one segmented bar per group with 2px gaps and the
 * stages as 44px links under it. The bar's track is the neutral ground with an inset hairline,
 * and any non-zero segment is at least 6px so a small amount is still seen. Amber appears only
 * on a row marked `tone: "warning"` (failed payouts), always with an icon and the reason in words.
 */
export function StageBars({
  groups,
  Link = PlainLink,
  className,
}: {
  groups: readonly StageGroup[];
  Link?: LinkComponent;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-6", className)}>
      {groups.map((group) => {
        const segments = segmentsOf(group);
        return (
          <section key={group.id} aria-labelledby={`stage-${group.id}`} className="min-w-0">
            <h4
              id={`stage-${group.id}`}
              className="mb-2 text-staff-xs font-medium text-staff-muted"
            >
              {group.title}
            </h4>
            <div
              aria-hidden
              data-stage-track=""
              className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-staff-neutral-bg p-px shadow-[inset_0_0_0_1px_var(--color-staff-line)]"
            >
              {segments.map((segment) => (
                <span
                  key={segment.id}
                  data-stage-segment={segment.id}
                  className={cn("block h-full min-w-1.5 rounded-full", TONE[segment.tone])}
                  style={{ flexGrow: segment.value, flexBasis: 0 }}
                />
              ))}
            </div>
            <ul className="m-0 mt-1 flex list-none flex-col p-0">
              {group.rows.map((row) => {
                const value = stageValue(row);
                return (
                  <li
                    key={row.id}
                    className="[&:not(:first-child)]:shadow-[inset_0_1px_0_var(--color-staff-line-subtle)]"
                  >
                    <Link
                      href={row.href}
                      className="flex min-h-11 items-center gap-2 rounded-staff-sm px-2 text-staff-sm transition-colors outline-none hover:bg-staff-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-staff-focus focus-visible:outline-solid"
                    >
                      {row.tone === "warning" ? (
                        <TriangleAlert
                          aria-hidden
                          className="size-4 shrink-0 text-staff-warning-fg"
                        />
                      ) : (
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            row.segment === false
                              ? "border border-staff-line-strong"
                              : TONE[segments.find((s) => s.id === row.id)?.tone ?? "subtle"],
                          )}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate text-staff-fg">
                        {row.label}
                        {row.warning ? (
                          <span
                            title={row.warningExact}
                            className="ml-2 text-staff-xs text-staff-warning-fg"
                          >
                            <span aria-hidden={row.warningExact ? true : undefined}>
                              {row.warning}
                            </span>
                            {row.warningExact ? (
                              <span className="sr-only">{row.warningExact}</span>
                            ) : null}
                          </span>
                        ) : null}
                      </span>
                      <span
                        title={value.exact}
                        className="font-medium tabular-nums whitespace-nowrap text-staff-fg"
                      >
                        <span aria-hidden={value.text !== value.exact || undefined}>
                          {value.text}
                        </span>
                        {value.text !== value.exact ? (
                          <span className="sr-only">{value.exact}</span>
                        ) : null}
                      </span>
                      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-staff-subtle" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
