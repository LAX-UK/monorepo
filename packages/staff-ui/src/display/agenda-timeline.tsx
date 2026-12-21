import { type LinkComponent, PlainLink, Skeleton, StatusBadge } from "@auction/ui/lax";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { formatStaffTime, londonZoneLabel } from "../lib/format.js";
import { HomePieceError, type HomePieceState } from "./home-piece-states.js";

export type AgendaEvent = {
  id: string;
  /** ISO time the event happens, shown in London time. */
  at: string;
  /** What happens: "Watches sale opens", "Data request due: J. Moore". */
  title: string;
  /** A second line: the department, the person, the line number. */
  detail?: string;
  /**
   * `legal` is a legal deadline: the only kind drawn in red, and labelled Legal. `sale` is a
   * sale opening or closing, labelled Sale with the live dot.
   */
  kind?: "legal" | "sale" | "other";
  /** A sale that is live now: its dot pulses. */
  live?: boolean;
  href?: string;
};

/** The most events the timeline lays out; the rest are counted. */
export const AGENDA_TIMELINE_MAX = 5;

/**
 * Body height in every state: five columns side by side from 768px, five stacked rows below it.
 * The skeleton and the error share it, so the card does not change size when either appears.
 */
const BODY_HEIGHT = "min-h-34 max-md:min-h-96";

/**
 * The events to draw: the last two that have passed, then what is next, five in all. `more` is
 * everything else that day, the earlier events left out of the window as well as the later ones.
 */
export function agendaWindow(events: readonly AgendaEvent[], now: Date) {
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const nowMs = now.getTime();
  const firstUpcoming = sorted.findIndex((event) => Date.parse(event.at) >= nowMs);
  const upcomingStart = firstUpcoming === -1 ? sorted.length : firstUpcoming;
  // Two past events before the next one, but five in all: with few left, fill from earlier ones.
  const start = Math.max(0, Math.min(upcomingStart - 2, sorted.length - AGENDA_TIMELINE_MAX));
  const shown = sorted.slice(start, start + AGENDA_TIMELINE_MAX);
  const more = sorted.length - shown.length;
  return { shown, more, nextId: sorted[firstUpcoming]?.id ?? null };
}

/** Where the now marker sits along the equal columns, as a fraction of the width. */
export function nowPosition(shown: readonly AgendaEvent[], now: Date): number {
  const nowMs = now.getTime();
  const past = shown.filter((event) => Date.parse(event.at) < nowMs).length;
  if (shown.length === 0 || past === 0) return 0;
  if (past === shown.length) return (shown.length - 0.5) / shown.length;
  const before = Date.parse((shown[past - 1] as AgendaEvent).at);
  const after = Date.parse((shown[past] as AgendaEvent).at);
  const fraction = after > before ? (nowMs - before) / (after - before) : 0.5;
  return (past - 1 + fraction) / shown.length;
}

function Tag({ kind, live }: { kind: "legal" | "sale"; live: boolean }) {
  if (kind === "legal") {
    return (
      <span className="inline-flex h-5 items-center rounded-staff-xs bg-staff-danger-bg px-1.5 text-staff-xs font-medium text-staff-danger-fg">
        Legal
      </span>
    );
  }
  return live ? (
    <StatusBadge tone="live" live className="[--lax-motion-pulse:var(--staff-motion-live-pulse)]">
      Sale
    </StatusBadge>
  ) : (
    <StatusBadge tone="live" shape="dot">
      Sale
    </StatusBadge>
  );
}

/**
 * Today as one timeline: sale openings and closings, telephone lines, collections and legal
 * dates in London time. Left to right with a now marker from 768px, top to bottom on a phone.
 * Up to five events in equal columns, then "N more today". Past events are muted and the next
 * one is semibold; red is for legal deadlines only.
 */
export function AgendaTimeline({
  events,
  now,
  Link = PlainLink,
  title = "Today",
  empty = "Nothing is scheduled for today.",
  state = "ready",
  retry,
  partial = false,
  className,
}: {
  events: readonly AgendaEvent[];
  now: Date;
  Link?: LinkComponent;
  title?: string;
  empty?: string;
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  /**
   * Some kinds of event could not be read, so the ones that could are drawn: a muted line says so,
   * with Try again. An empty day is only claimed when every source answered.
   */
  partial?: boolean;
  className?: string;
}) {
  const frame = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  const heading = (
    <h2 className="flex items-baseline justify-between gap-3 border-b border-staff-line-subtle px-4 py-3 font-staff text-staff-md font-semibold text-staff-fg">
      {title}
      <span className="text-staff-xs font-normal text-staff-muted">
        London time, {londonZoneLabel(now)}
      </span>
    </h2>
  );
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frame}>
        {heading}
        <div aria-hidden className={cn("px-4 py-4", BODY_HEIGHT)}>
          <div className="flex flex-col gap-4 md:grid md:grid-cols-5 md:gap-x-4 md:gap-y-0">
            {Array.from({ length: AGENDA_TIMELINE_MAX }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
              <div key={index} className="flex min-w-0 flex-col gap-1 md:pt-11">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-full max-w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }
  if (state === "error") {
    return (
      <section aria-label={title} className={frame}>
        {heading}
        <HomePieceError
          title={title}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName={BODY_HEIGHT}
        />
      </section>
    );
  }
  const notice = partial ? (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-staff-xs text-staff-muted">
      Some events could not load
      {retry}
    </p>
  ) : null;
  const { shown, more, nextId } = agendaWindow(events, now);
  const nowMs = now.getTime();
  const pastCount = shown.filter((event) => Date.parse(event.at) < nowMs).length;
  const position = nowPosition(shown, now);
  const nowRow = (
    <li
      key="now"
      data-agenda-now
      style={
        {
          "--agenda-now": `${(position * 100).toFixed(2)}%`,
          // Keep the label inside the card when it sits at either end.
          "--agenda-shift": position < 0.06 ? "0%" : position > 0.94 ? "-100%" : "-50%",
        } as React.CSSProperties
      }
      className="flex items-center gap-2 text-staff-xs font-medium text-staff-fg max-md:ml-5 md:absolute md:top-0 md:left-[var(--agenda-now)] md:z-10 md:translate-x-[var(--agenda-shift)] md:flex-col md:gap-0"
    >
      <span className="rounded-staff-xs bg-staff-ink px-1.5 py-0.5 text-staff-on-ink tabular-nums">
        Now {formatStaffTime(now)}
      </span>
      <span aria-hidden className="h-px flex-1 bg-staff-ink md:h-2 md:w-px md:flex-none" />
    </li>
  );
  const rows = shown.map((event) => {
    const past = Date.parse(event.at) < nowMs;
    const next = event.id === nextId;
    const kind = event.kind ?? "other";
    const content = (
      <>
        <span className="flex items-center gap-2">
          <time
            dateTime={event.at}
            className={cn("tabular-nums", next ? "font-semibold" : "font-medium")}
          >
            {formatStaffTime(event.at)}
          </time>
          {kind === "legal" || kind === "sale" ? (
            <Tag kind={kind} live={Boolean(event.live) && !past} />
          ) : null}
        </span>
        <span className={cn("text-staff-sm", next ? "font-semibold" : "font-normal")}>
          {event.title}
        </span>
        {event.detail ? (
          <span className="text-staff-xs text-staff-muted">{event.detail}</span>
        ) : null}
      </>
    );
    const tone = past ? "text-staff-muted" : "text-staff-fg";
    const frame = cn("flex min-w-0 flex-col gap-0.5 rounded-staff-sm", tone);
    return (
      <li
        key={event.id}
        data-past={past ? "" : undefined}
        aria-current={next ? "true" : undefined}
        className="relative flex min-w-0 gap-3 md:block md:pt-11"
      >
        <span
          aria-hidden
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full md:absolute md:top-7 md:left-0 md:mt-0",
            kind === "legal" && !past
              ? "bg-staff-danger-dot"
              : past
                ? "bg-staff-neutral-dot"
                : "bg-staff-ink",
          )}
        />
        {event.href ? (
          <Link href={event.href} className={cn("staff-focus -mx-1 px-1 hover:underline", frame)}>
            {content}
          </Link>
        ) : (
          <div className={frame}>{content}</div>
        )}
      </li>
    );
  });
  const list = [...rows];
  // The marker sits after the events that have passed (or first when none have).
  list.splice(pastCount, 0, nowRow);
  return (
    <section aria-label={title} className={frame}>
      {heading}
      {shown.length === 0 ? (
        <div className="px-4 py-4">
          <p className="text-staff-sm text-staff-muted">{empty}</p>
          {notice}
        </div>
      ) : (
        <div className="px-4 py-4">
          <ol
            className={cn(
              "relative flex flex-col gap-4 md:grid md:gap-x-4 md:gap-y-0",
              // From 768px the rule runs through the dots' centres: the dots sit 7 units down (md:top-7)
              // and are 2 wide (size-2), so the centre is 8 down (md:before:top-8).
              "before:absolute before:top-0.75 md:before:top-8 md:before:-translate-y-1/2 before:left-0.75 before:h-full before:w-px before:bg-staff-line md:before:h-px md:before:w-full",
            )}
            style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
          >
            {list}
          </ol>
          {more > 0 ? (
            <p className="mt-3 text-staff-xs text-staff-muted">{more} more today</p>
          ) : null}
          {notice}
        </div>
      )}
    </section>
  );
}
