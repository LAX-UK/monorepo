import * as React from "react";
import { cn } from "../lib/utils.js";

export type RecordListProps = {
  /** Names the list for assistive technology: "Your consignments". */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  /**
   * `card` (default) is the framed white card. `inset` is the grouped list: a sunken group under
   * an optional `label`, with an optional `footer` note.
   */
  variant?: "card" | "inset";
  /** A small heading over a grouped list; it also names the list when no other name is given. */
  label?: string;
  /** A note under a grouped list. */
  footer?: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * The card that holds record rows: one hairline frame, a divider between rows. It is a size
 * container: a narrow list (a phone, a side column) stacks each row, and from 42rem the row runs
 * on one line, whatever the window width. `variant="inset"` draws the grouped list instead, with
 * a `label` above and a `footer` below.
 */
export function RecordList({
  className,
  children,
  variant = "card",
  label,
  footer,
  ...aria
}: RecordListProps) {
  const labelId = React.useId();
  const named = aria["aria-label"] === undefined && aria["aria-labelledby"] === undefined;
  const list = (
    <ul
      {...aria}
      {...(label && named ? { "aria-labelledby": labelId } : {})}
      className={cn(
        "@container overflow-hidden rounded-lax-card border border-lax-line",
        // The grouped list draws no divider: each old settings row was the last child of its own
        // link, so its divider never showed, and the rows are exactly 44px apart.
        variant === "inset" ? "bg-lax-sunken" : "divide-y divide-lax-line bg-lax-surface",
        variant === "card" && className,
      )}
    >
      {children}
    </ul>
  );
  if (variant !== "inset") return list;
  return (
    <div className={cn("space-y-2", className)}>
      {label ? (
        <p id={labelId} className="px-4 font-lax text-lax-12 font-semibold text-lax-muted">
          {label}
        </p>
      ) : null}
      {list}
      {footer ? <p className="px-4 font-lax text-lax-12 text-lax-muted">{footer}</p> : null}
    </div>
  );
}

type LinkComponent = React.ElementType<{
  href: string;
  className?: string;
  children?: React.ReactNode;
  "data-record-link"?: boolean;
  "aria-current"?: "page";
  rel?: string;
  target?: string;
}>;

export type RecordRowProps = {
  /** A thumbnail (`RecordRowMedia`) or initials. */
  leading?: React.ReactNode;
  title: React.ReactNode;
  /** Opens the record. The title becomes a link that covers the whole row. */
  href?: string;
  /** The link to render, for example the framework's client-side link. Defaults to `<a>`. */
  linkAs?: LinkComponent;
  /** `rel` of the link, for a record that lives on another site ("noopener noreferrer"). */
  rel?: string;
  /** `target` of the link. */
  target?: string;
  /**
   * `card` (default) is a row of a framed list. `inset` is a row of an inset list (pass the same
   * to `RecordList`): the settings-list row, 44px tall, with the title and its note free to wrap.
   */
  variant?: "card" | "inset";
  /**
   * This row is the page the reader is on: the link says `aria-current="page"` and the row is
   * drawn selected. Needs `href`.
   */
  current?: boolean;
  /**
   * A decorative mark at the end of the row, such as a chevron or an external-link arrow. It is
   * hidden from assistive technology and takes no clicks: the row's link is what acts. Use
   * `action` for anything the reader can press.
   */
  trailing?: React.ReactNode;
  /** One line of facts, shown with "·" between them. Empty entries are dropped. */
  meta?: readonly React.ReactNode[];
  /**
   * One more fact for a narrow row only, for a fact a wide row says elsewhere (in a figure's
   * `note`), so it is never said twice.
   */
  metaNarrow?: React.ReactNode;
  /**
   * The position in `meta` of the one fact that gives way to a long value. When set, a wide row
   * keeps its facts on one line, truncating that fact, in tabular figures; a narrow row wraps
   * them as usual. Without it, facts wrap at every width.
   */
  metaShrink?: number;
  /** A status badge. */
  status?: React.ReactNode;
  /** A figure, such as an amount; right-aligned with tabular digits. */
  value?: React.ReactNode;
  /**
   * Several labelled figures ("£6,800 current bid", "£6,200 your maximum"), right-aligned in a
   * row of cells before the status. A narrow list shows the first one beside the status, on one
   * line ("£6,800 current bid"); the record holds the rest. Use `value` for a single unlabelled
   * figure.
   */
  figures?: readonly RecordFigure[];
  /**
   * How a narrow list shows `figures`: only the first beside the status (`"lead"`, the default),
   * or every one (`"all"`), on one line in the wide row's order with "·" between them, each
   * "value label" kept together when the line wraps, and the status on the line under them.
   */
  figuresNarrow?: "lead" | "all";
  /**
   * Line the row up with the other rows of its list: on a wide list the status and the action
   * keep their width even when this row has none (pass `action={null}` to keep the action
   * column on a row without one), so figures and badges form columns. A narrow
   * list keeps such a row to its title, facts, status and lead figure: the row opens the record,
   * where the step is.
   */
  aligned?: boolean;
  /** At most one inline action. Anything else goes in `menu`. */
  action?: React.ReactNode;
  /**
   * Keep `action` on the title's line, right-aligned, in a narrow list too (a download beside the
   * document it saves), instead of dropping it to the line under the facts. The status and
   * figures still follow under the facts when narrow.
   */
  actionBeside?: boolean;
  /**
   * The record waits on the reader and `action` is the step that clears it (outbid, to pay,
   * needs changes, choose what happens next). A narrow list shows that one action full width
   * under the row's facts instead of leaving it in the "…" menu; a wide list keeps it in its
   * column as for any aligned row.
   */
  needsYou?: boolean;
  /** The persistent "…" menu. */
  menu?: React.ReactNode;
  /** Content under the row that belongs to it, such as a progress line. */
  detail?: React.ReactNode;
  "aria-label"?: string;
  className?: string;
};

/** One labelled figure in a row: the value, then what it is. */
export type RecordFigure = {
  /** Keys the cell; the label is used when this is left out. */
  id?: string;
  value: React.ReactNode;
  label: string;
  /**
   * A narrow list reads the label first ("choose by 12 Nov"), as a date reads, instead of after
   * the value ("£6,800 current bid"). A wide list keeps the value above its label either way.
   */
  labelFirst?: boolean;
  /**
   * The record has no such figure yet, and `value` says so in words ("Estimate after review"):
   * drawn muted and allowed to wrap, with the label kept for readers only, so a missing figure
   * never reads as a dash under a label.
   */
  pending?: boolean;
  /**
   * A line in the label's place, one line under the value ("20:00 in Cairo"). The label stays
   * for readers only, so the cell keeps its height.
   */
  note?: React.ReactNode;
  /**
   * A wide row gives this cell room (9rem) for a note that names a day, while the page knows the
   * visitor's clock differs from London's (`html.tz-away`). Give it to every row's cell in the
   * column, so the columns of a list stay aligned.
   */
  roomyWhenAway?: boolean;
  /**
   * A narrow list leaves this figure out, for a figure that is only a dash until the record has
   * one ("current bid" on a lot that has not opened). A wide list keeps its cell so the columns
   * still line up. It applies when every figure shows (figuresNarrow "all"); in the default
   * mode only the lead figure shows, and the lead figure is never hidden.
   */
  hiddenNarrow?: boolean;
};

/**
 * A row's figures as a description list. Wide, each value sits above its label in a cell of
 * fixed width, so the columns of a list line up from row to row; narrow, only the first shows,
 * as "value label" on one line.
 */
function RecordFigures({
  figures,
  all = false,
}: {
  figures: readonly RecordFigure[];
  /** Narrow, show every figure on one line with "·" between them (`figuresNarrow="all"`). */
  all?: boolean;
}) {
  const list = (
    <dl
      data-record-figures
      className={cn(
        "flex min-w-0 items-baseline @2xl:shrink-0",
        // Each figure carries its dot in front, and the line is shifted left by one dot (and its
        // gap) and clipped, so a wrapped line starts with a figure, not a dot, as in the facts.
        all ? "-ml-5 flex-wrap @2xl:ml-0 @2xl:flex-nowrap @2xl:gap-6" : "gap-6",
      )}
    >
      {figures.map((figure, index) => (
        <div
          key={figure.id ?? figure.label}
          className={cn(
            "min-w-0 items-baseline gap-1",
            "@2xl:w-28 @2xl:flex-col @2xl:items-end @2xl:gap-0 @2xl:text-right",
            all && figure.hiddenNarrow
              ? "hidden @2xl:flex"
              : all
                ? "flex shrink-0 whitespace-nowrap before:w-4 before:shrink-0 before:text-center before:font-lax before:text-lax-13 before:text-lax-muted before:content-['·'_/_''] @2xl:shrink @2xl:whitespace-normal @2xl:before:content-none"
                : index === 0
                  ? "flex"
                  : "hidden @2xl:flex",
            figure.roomyWhenAway && "[html.tz-away_&]:@2xl:w-36",
          )}
        >
          <dt
            // Joined, not merged: the type step and the colour are both `text-` classes.
            className={
              figure.note
                ? "sr-only"
                : figure.pending
                  ? all
                    ? // Narrow, the label reads first, as a fact: "you receive: After payment".
                      "order-1 font-lax text-lax-13 leading-5 text-lax-muted after:content-[':'] @2xl:sr-only"
                    : "sr-only"
                  : `truncate font-lax text-lax-13 leading-5 text-lax-muted ${
                      figure.labelFirst ? "order-1 @2xl:order-2" : "order-2"
                    }`
            }
          >
            {figure.label}
          </dt>
          <dd
            className={
              figure.pending
                ? all
                  ? // Narrow, said at the weight of the figure beside it; wide, muted in its cell.
                    "order-2 font-lax text-lax-14 leading-5.5 font-medium text-lax-fg @2xl:text-lax-13 @2xl:leading-5 @2xl:font-normal @2xl:text-lax-muted"
                  : "font-lax text-lax-13 leading-5 text-lax-muted"
                : `truncate font-lax text-lax-14 leading-5.5 font-medium tabular-nums text-lax-fg ${
                    figure.labelFirst ? "order-2 @2xl:order-1" : "order-1"
                  }`
            }
          >
            {figure.value}
          </dd>
          {figure.note ? (
            <dd className="order-2 w-full min-w-0 truncate font-lax text-lax-13 leading-5 whitespace-nowrap text-lax-muted">
              {figure.note}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
  return all ? (
    <div className="min-w-0 basis-full overflow-hidden @2xl:basis-auto @2xl:overflow-visible">
      {list}
    </div>
  ) : (
    list
  );
}

function isShown(node: React.ReactNode): boolean {
  return node !== null && node !== undefined && node !== false && node !== "";
}

/**
 * The facts, with a dot between them. When the line wraps, each line starts with a fact, not a
 * dot: every fact carries its dot in front, and the line is shifted left by one dot's width and
 * clipped, so the dot that would open a line falls outside it. The dot is silent to readers.
 */
function MetaLine({
  items,
  shrink,
  narrowOnly,
  inset = false,
}: {
  items: readonly React.ReactNode[];
  shrink?: number | undefined;
  narrowOnly?: React.ReactNode;
  /** The note of a settings row: 12px, and it wraps instead of truncating. */
  inset?: boolean;
}) {
  const shown = items.flatMap((item, index) => (isShown(item) ? [{ item, index }] : []));
  if (isShown(narrowOnly)) shown.push({ item: narrowOnly, index: items.length });
  if (shown.length === 0) return null;
  const oneLine = shrink !== undefined;
  return (
    <p
      data-record-meta
      className={`mt-0.5 overflow-hidden font-lax ${
        inset ? "text-lax-12" : "text-lax-13 leading-5"
      } text-lax-muted${oneLine ? " tabular-nums" : ""}`}
    >
      <span className={`-ml-4 flex min-w-0 flex-wrap${oneLine ? " @2xl:flex-nowrap" : ""}`}>
        {/* Facts are positional: the caller's order is the reading order. */}
        {shown.map(({ item, index }) => (
          <span
            key={index}
            data-record-fact
            className={`flex min-w-0 before:w-4 before:shrink-0 before:text-center before:content-['·'_/_'']${
              oneLine && index !== shrink ? " @2xl:shrink-0" : ""
            }${index === items.length && isShown(narrowOnly) ? " @2xl:hidden" : ""}`}
          >
            <span className={inset ? "min-w-0" : "min-w-0 truncate"}>{item}</span>
          </span>
        ))}
      </span>
    </p>
  );
}

/**
 * One record in a list: thumbnail or initials, title, one line of facts, a status, a figure, one
 * action and a "…" menu. When the row has an `href` the whole row opens the record and its own
 * controls stay clickable above that link. In a narrow list the facts, status and action move
 * under the title and long text wraps or truncates, so nothing runs past the card edge.
 */
export function RecordRow({
  leading,
  title,
  href,
  linkAs: Link = "a",
  rel,
  target,
  variant = "card",
  current = false,
  trailing,
  meta = [],
  metaShrink,
  metaNarrow,
  status,
  value,
  figures = [],
  figuresNarrow = "lead",
  aligned = false,
  action,
  actionBeside = false,
  needsYou = false,
  menu,
  detail,
  className,
  ...aria
}: RecordRowProps) {
  const inset = variant === "inset";
  const stacksAction = needsYou && isShown(action);
  const besideAction = actionBeside && !stacksAction && isShown(action);
  const hasFoot =
    aligned || isShown(status) || isShown(value) || isShown(action) || figures.length > 0;
  return (
    <li
      {...aria}
      data-record-row
      {...(current ? { "data-current": "" } : {})}
      className={cn(
        "relative flex flex-col gap-3 px-4 py-3",
        // A settings row keeps the old list row's height: 44px, not the record row's 56px.
        inset ? "min-h-[var(--tap-target-min,44px)]" : "min-h-14 @2xl:px-5",
        href &&
          "motion-safe:transition-colors has-[[data-record-link]:focus-visible]:outline-2 has-[[data-record-link]:focus-visible]:-outline-offset-2 has-[[data-record-link]:focus-visible]:outline-lax-focus has-[[data-record-link]:focus-visible]:outline-solid",
        href && (inset ? "hover:bg-lax-neutral-bg/60" : "hover:bg-lax-sunken"),
        current && "bg-lax-selected ring-1 ring-lax-line-strong",
        className,
      )}
    >
      <div className={cn("flex min-w-0 gap-3", inset ? "items-center" : "@2xl:gap-4")}>
        {isShown(leading) ? (
          <span className={cn("shrink-0", inset ? "self-center" : "self-start @2xl:self-center")}>
            {leading}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div
            className={cn(
              besideAction
                ? // The title and facts in the first column, the action beside them, and the rest
                  // (the foot's other items) in the column under the facts.
                  "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 @2xl:flex @2xl:gap-4"
                : "flex min-w-0 flex-col gap-2",
              "@2xl:flex-row @2xl:items-center @2xl:gap-4",
            )}
          >
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "font-lax text-lax-14 font-medium text-lax-fg",
                  inset ? "leading-5" : "truncate leading-5.5",
                )}
              >
                {href ? (
                  <Link
                    href={href}
                    data-record-link
                    {...(current ? { "aria-current": "page" as const } : {})}
                    {...(rel !== undefined ? { rel } : {})}
                    {...(target !== undefined ? { target } : {})}
                    // A block at least 24px tall (WCAG 2.5.8) without moving the line: the padding
                    // is taken back by the margin. The whole row stays the click area (after:).
                    className={cn(
                      "-my-[3px] block py-[3px] after:absolute after:inset-0 focus-visible:outline-none",
                      !inset && "truncate",
                    )}
                  >
                    {title}
                  </Link>
                ) : (
                  title
                )}
              </p>
              <MetaLine items={meta} shrink={metaShrink} narrowOnly={metaNarrow} inset={inset} />
            </div>
            {hasFoot ? (
              <div
                data-record-foot
                className={cn(
                  besideAction
                    ? // Narrow, the foot's items join the grid: status and figures under the
                      // facts, the action beside them.
                      "contents @2xl:flex @2xl:min-w-0 @2xl:items-center @2xl:gap-x-3 @2xl:gap-y-2"
                    : "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2",
                  "@2xl:shrink-0 @2xl:flex-nowrap @2xl:justify-end",
                )}
              >
                {figures.length > 0 ? (
                  <RecordFigures figures={figures} all={figuresNarrow === "all"} />
                ) : null}
                {isShown(status) || aligned ? (
                  <span
                    data-record-status
                    className={cn(
                      "shrink-0",
                      besideAction && "col-start-1 justify-self-start @2xl:col-auto",
                      // Narrow, the status leads the line and the figure follows it; with every
                      // figure shown, the figures take their own line and the status follows.
                      figures.length > 0 && figuresNarrow === "lead" && "-order-1 @2xl:order-none",
                      aligned && "@2xl:flex @2xl:w-32 @2xl:justify-start",
                      !isShown(status) && "hidden",
                    )}
                  >
                    {status}
                  </span>
                ) : null}
                {isShown(value) ? (
                  <span
                    className={cn(
                      "shrink-0 font-lax text-lax-14 leading-5.5 font-medium tabular-nums text-lax-fg",
                      besideAction && "col-start-1 justify-self-start @2xl:col-auto",
                    )}
                  >
                    {value}
                  </span>
                ) : null}
                {isShown(action) || (aligned && action !== undefined) ? (
                  <span
                    data-record-action
                    {...(stacksAction ? { "data-needs-you": "" } : {})}
                    className={cn(
                      "relative z-10",
                      stacksAction
                        ? // Narrow: its own full-width line under the facts. Wide: the aligned column.
                          "order-last basis-full [&>*]:w-full @2xl:order-none @2xl:flex @2xl:w-40 @2xl:basis-auto"
                        : cn(
                            besideAction
                              ? "col-start-2 row-start-1 shrink-0 @2xl:col-auto @2xl:row-auto"
                              : "ml-auto shrink-0 @2xl:ml-0",
                            // The button fills the column, so every row's action has one width.
                            aligned && "hidden @2xl:flex @2xl:w-40 @2xl:[&>*]:w-full",
                          ),
                      !isShown(action) && "hidden",
                    )}
                  >
                    {action}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {aligned && !isShown(menu) ? (
          <span aria-hidden className="hidden size-10 shrink-0 @2xl:block" />
        ) : null}
        {isShown(menu) ? (
          <span className="relative z-10 -my-1 -mr-2 shrink-0 self-start @2xl:my-0 @2xl:self-center">
            {menu}
          </span>
        ) : null}
        {isShown(trailing) ? (
          <span
            aria-hidden
            data-record-trailing
            className={cn(
              "pointer-events-none shrink-0 self-center",
              current ? "text-lax-ink" : "text-lax-muted",
            )}
          >
            {trailing}
          </span>
        ) : null}
      </div>
      {isShown(detail) ? (
        // Full width in a narrow list, so a progress line has room; under the title when wide.
        <div
          data-record-detail
          className={cn("relative z-10 min-w-0", isShown(leading) && "@2xl:pl-16")}
        >
          {detail}
        </div>
      ) : null}
    </li>
  );
}

export type RecordRowMediaProps = {
  /** An image element sized to fill, or a placeholder. */
  children: React.ReactNode;
  className?: string;
};

/**
 * The 48px square thumbnail at the start of a row, with a hairline inside its edge so a pale or
 * dark artwork keeps its shape on either theme.
 */
export function RecordRowMedia({ children, className }: RecordRowMediaProps) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block size-12 overflow-hidden rounded-md bg-lax-neutral-bg",
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-md after:ring-1 after:ring-lax-line after:ring-inset",
        className,
      )}
    >
      {children}
    </span>
  );
}
