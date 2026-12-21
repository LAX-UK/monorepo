import { type LinkComponent, StatusBadge, type StatusPresentation, Tooltip } from "@auction/ui/lax";
import { ChevronRight } from "lucide-react";
import { cn } from "../lib/cn.js";
import { ProgressBar, type ProgressTone } from "./progress-bar.js";
import { StaffPicture } from "./staff-picture.js";

export type ProgressListRowProps = {
  /** The whole row opens this. */
  href: string;
  Link: LinkComponent;
  title: string;
  department: string;
  /** The cover picture; a hatched placeholder when null. */
  cover: string | null;
  /** Where it is in time, worded by the caller: "Opens Thu 24 Dec · In 3 days". */
  dates: string;
  /** What is counted, in words beside the bar: "96 of 120 published". */
  progressLabel: string;
  value: number;
  max: number;
  progressTone?: ProgressTone;
  status: StatusPresentation;
  /** Why it is not ready. They are the status badge's tooltip and are read with the row. */
  blockers?: readonly string[];
  /** Small neutral tags beside the title: "On ATG". */
  tags?: readonly string[];
  className?: string;
};

/**
 * One row of a progress list (Sales: live and coming up): a cover, the title and department,
 * its dates, a bar with the count in words, a status badge and a chevron. The whole row is one
 * link; the badge sits above it so its tooltip can list what is blocking, on hover and focus.
 */
export function ProgressListRow({
  href,
  Link,
  title,
  department,
  cover,
  dates,
  progressLabel,
  value,
  max,
  progressTone = "neutral",
  status,
  blockers = [],
  tags = [],
  className,
}: ProgressListRowProps) {
  const badge = (
    <StatusBadge
      tone={status.tone}
      live={status.live ?? false}
      {...(status.shape ? { shape: status.shape } : {})}
    >
      {status.label}
    </StatusBadge>
  );
  return (
    <li
      className={cn(
        "group relative flex min-h-11 flex-wrap items-center gap-3 sm:flex-nowrap px-4 py-3 transition-colors hover:staff-overlay-hover",
        className,
      )}
    >
      <StaffPicture
        src={cover}
        alt=""
        title={title}
        decorative
        className="size-14 shrink-0 rounded-staff-sm border border-staff-line bg-staff-sunken"
        imgClassName="object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <Link
            href={href}
            className="staff-focus-inset min-w-0 text-staff-sm font-medium text-staff-fg after:absolute after:inset-0 after:content-['']"
          >
            {title}
          </Link>
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex h-5 items-center rounded-staff-xs bg-staff-neutral-bg px-1.5 text-staff-xs font-medium text-staff-neutral-fg"
            >
              {tag}
            </span>
          ))}
        </div>
        <p className="text-staff-xs text-staff-muted">
          {department} · {dates}
        </p>
        <div className="flex items-center gap-3">
          <ProgressBar
            value={value}
            max={max}
            tone={progressTone}
            className="h-1 min-w-16 max-w-48 flex-1"
          />
          <span className="shrink-0 whitespace-nowrap text-staff-xs tabular-nums text-staff-muted">
            {progressLabel}
          </span>
        </div>
      </div>
      <div className="relative z-10 flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:pl-[68px]">
        {blockers.length > 0 ? (
          <Tooltip label={`Blocking: ${blockers.join("; ")}`} side="left" multiline>
            <span
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the badge's tooltip must reach keyboards
              tabIndex={0}
              className="staff-focus rounded-staff-xs"
            >
              {badge}
            </span>
          </Tooltip>
        ) : (
          badge
        )}
        <ChevronRight aria-hidden className="size-4 text-staff-subtle" />
      </div>
    </li>
  );
}

/** The card that holds ProgressListRows, with a title and an optional closing link. */
export function ProgressList({
  title,
  children,
  footer,
  className,
}: {
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn("rounded-staff-lg border border-staff-line bg-staff-surface", className)}
    >
      <h2 className="border-b border-staff-line-subtle px-4 py-3 font-staff text-staff-md font-semibold text-staff-fg">
        {title}
      </h2>
      <ul className="divide-y divide-staff-line-subtle">{children}</ul>
      {footer}
    </section>
  );
}
