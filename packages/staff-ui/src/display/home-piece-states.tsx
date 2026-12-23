import { type LinkComponent, PlainLink } from "@auction/ui/lax";
import type * as React from "react";
import { cn } from "../lib/cn.js";

/** The states a Home list piece can be in besides its content. */
export type HomePieceState = "ready" | "loading" | "error";

/**
 * The error body every Home list piece shares: "<Section> could not load", the reassurance that
 * the rest of Home is current, and Try again. It is drawn at the piece's own body height (the
 * same class its skeleton uses), so the card does not change size when it fails.
 */
export function HomePieceError({
  title,
  listName,
  listHref,
  listProper = false,
  retry,
  Link = PlainLink,
  heightClassName,
  heightStyle,
  compact = false,
  className,
}: {
  /** The section's title: "Live now", "Today", "Sales". */
  title: string;
  /**
   * What "open the …" names: "saleroom", "sales list". Left out when the piece has no list to
   * open (Today has none): the message then ends at "The rest of Home is up to date."
   */
  listName?: string;
  /** Where that list is; the name is plain text when it is left out. */
  listHref?: string;
  /** The name is a proper name ("Works"): it reads "open Works", not "open the Works". */
  listProper?: boolean;
  /** The Try again control, supplied by the page. */
  retry?: React.ReactNode;
  Link?: LinkComponent;
  /** The body height class shared with the piece's skeleton. */
  heightClassName?: string;
  /** The same height as a style, for a height that follows a row count. */
  heightStyle?: React.CSSProperties;
  /** One line: the title and Try again, for a piece that is one line tall. */
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <div
        role="alert"
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-staff-sm",
          heightClassName,
          className,
        )}
        style={heightStyle}
      >
        <p className="font-medium text-staff-fg">{title} could not load</p>
        {listName && listHref ? (
          <p className="text-staff-muted">
            Open {listProper ? "" : "the "}
            <Link href={listHref} className="staff-focus rounded-staff-xs text-staff-fg underline">
              {listName}
            </Link>
            .
          </p>
        ) : null}
        {retry}
      </div>
    );
  }
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col justify-center gap-1 px-4 py-4 text-staff-sm",
        heightClassName,
        className,
      )}
      style={heightStyle}
    >
      <p className="font-medium text-staff-fg">{title} could not load</p>
      <p className="text-staff-muted">
        {listName ? (
          <>
            The rest of Home is up to date. Try again, or open {listProper ? "" : "the "}
            {listHref ? (
              <Link
                href={listHref}
                className="staff-focus rounded-staff-xs text-staff-fg underline"
              >
                {listName}
              </Link>
            ) : (
              listName
            )}
            .
          </>
        ) : (
          "The rest of Home is up to date."
        )}
      </p>
      {retry ? <div className="mt-1 flex">{retry}</div> : null}
    </div>
  );
}
