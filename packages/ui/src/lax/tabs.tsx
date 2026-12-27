"use client";

import * as React from "react";
import { ScrollRow } from "../components/ui/scroll-row.js";
import { cn } from "../lib/utils.js";

export type TabPanelItem = {
  id: string;
  /** The tab's first line, in the tab text style. */
  label: React.ReactNode;
  /** An optional second line: small, muted, tabular (a close time, a count). */
  detail?: React.ReactNode;
  /** The accessible name when it differs from the visible text. */
  name?: string;
  panel: React.ReactNode;
};

/**
 * Tabs that switch a panel in place, with no URL change: a tablist of tabs and one tabpanel
 * each. Arrow keys, Home and End move between tabs (one tab stop, roving focus). Every panel is
 * rendered and stacked in one cell, so the region keeps the height of the tallest and nothing
 * moves when the tab changes; inactive panels are inert and hidden from assistive technology.
 * The row scrolls sideways when the tabs do not fit, with a fade at the edge while more remain;
 * `trailing` (a link such as "All live sales") stays in view beside the tabs, never scrolled away.
 *
 * Use `TabNav` when each tab is its own page and URL, and `SegmentedControl` for two to four
 * short options that change a view setting. Use `Tabs` when the choices are peer content that the
 * reader switches between on one page.
 */
export function Tabs({
  items,
  value,
  onValueChange,
  label,
  trailing,
  className,
  barClassName,
}: {
  items: readonly TabPanelItem[];
  value: string;
  onValueChange: (id: string) => void;
  /** Accessible name of the tablist. */
  label: string;
  trailing?: React.ReactNode;
  className?: string;
  /** Added to the row of tabs only, to line it up with a page shell the panels must escape. */
  barClassName?: string;
}) {
  const base = React.useId();
  const tabRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = (id: string) => `${base}-panel-${id}`;
  const detailId = (id: string) => `${base}-detail-${id}`;

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const at = items.findIndex((item) => item.id === value);
    const last = items.length - 1;
    const target =
      event.key === "ArrowRight"
        ? items[at >= last ? 0 : at + 1]
        : event.key === "ArrowLeft"
          ? items[at <= 0 ? last : at - 1]
          : event.key === "Home"
            ? items[0]
            : event.key === "End"
              ? items[last]
              : undefined;
    if (!target) return;
    event.preventDefault();
    onValueChange(target.id);
    const node = tabRefs.current.get(target.id);
    node?.focus();
    node?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  return (
    <div className={className}>
      {/* The shell's padding sits on this outer box, so the line under the tabs spans the content only. */}
      <div className={barClassName}>
        <div className="flex min-w-0 items-center gap-4 border-b border-lax-line">
          {/* Room for the focus ring on every side; the left margin keeps the first label on the content edge. */}
          <ScrollRow ringRoom className="-ml-3.5 flex flex-1 items-center">
            <div
              role="tablist"
              aria-label={label}
              onKeyDown={onKeyDown}
              className="flex w-max items-stretch gap-0.5"
            >
              {items.map((item) => {
                const active = item.id === value;
                return (
                  <button
                    key={item.id}
                    ref={(node) => {
                      if (node) tabRefs.current.set(item.id, node);
                      else tabRefs.current.delete(item.id);
                    }}
                    type="button"
                    role="tab"
                    id={tabId(item.id)}
                    aria-selected={active}
                    aria-controls={panelId(item.id)}
                    aria-label={item.name}
                    // Without a name the tab is named by its content, detail included: describing it by the
                    // same text would only say it twice.
                    aria-describedby={item.name && item.detail ? detailId(item.id) : undefined}
                    tabIndex={active ? 0 : -1}
                    onClick={() => onValueChange(item.id)}
                    className={cn(
                      "lax-focus relative flex min-h-11 shrink-0 flex-col items-start justify-center rounded-lax-control px-2.5 py-1.5 text-left md:max-w-none",
                      // On a phone a tab never outgrows the room beside the trailing link, so a long
                      // title ends in an ellipsis and the ring stays whole at the scroll end.
                      trailing ? "max-md:max-w-[calc(100vw-9rem)]" : "max-md:max-w-[72vw]",
                      "after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full",
                      active ? "after:bg-lax-ink" : "",
                    )}
                  >
                    <span
                      className={cn(
                        "max-w-full truncate text-lax-ui font-medium",
                        active ? "text-lax-fg" : "text-lax-muted",
                      )}
                    >
                      {item.label}
                    </span>
                    {item.detail ? (
                      <span
                        id={detailId(item.id)}
                        className="max-w-full truncate text-lax-12 leading-4 text-lax-muted tabular-nums md:text-lax-13"
                      >
                        {item.detail}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </ScrollRow>
          {trailing ? <span className="shrink-0">{trailing}</span> : null}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)]">
        {items.map((item) => {
          const active = item.id === value;
          return (
            <div
              key={item.id}
              role="tabpanel"
              id={panelId(item.id)}
              aria-labelledby={tabId(item.id)}
              inert={!active}
              className={cn("col-start-1 row-start-1", !active && "invisible")}
            >
              {item.panel}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * @deprecated `@auction/ui/lax/tabs` used to hold the tab bar family (`TabNav`, `OverflowTabs`,
 * `SecondaryTabNav`, `SegmentedControl`, `SegmentedLinks`, `Count`). It now holds `Tabs`, and the
 * tab bar family lives in `@auction/ui/lax/tab-nav`. These re-exports keep old imports working
 * for one release; import from `tab-nav` instead.
 */
export {
  Count,
  OverflowTabs,
  SecondaryTabNav,
  SegmentedControl,
  SegmentedLinks,
  TabNav,
  type CountTone,
  type SegmentOption,
  type TabNavItem,
} from "./tab-nav.js";
