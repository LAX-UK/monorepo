"use client";

import { StaffButton, formatStaffTime } from "@auction/staff-ui";
import type * as React from "react";
import { staleSince } from "./home-freshness";
import { useHomeRefreshState } from "./home-refresh-context";
import { HOME_RETRY_CLASS } from "./home-retry";

/**
 * A caption with its freshness after it (H25): "· updated 14:30" once the figures are more than a
 * minute old, "Couldn't refresh · showing 14:25 · Try again" when a refresh failed, and "refreshing"
 * only when one is slow. It stays one quiet line of the caption, so the line never changes height.
 * Inside a refreshing block it follows the block's clock and failures; `updated` and
 * `refreshFailed` set it by hand (the kit sheets).
 */
export function HomeFreshnessCaption({
  caption,
  generatedAt,
  now,
  updated,
  refreshFailed,
  retry,
}: {
  caption: React.ReactNode;
  /** When the figures were taken (ISO). */
  generatedAt?: string | undefined;
  /** The clock outside a refreshing block. */
  now?: Date | undefined;
  updated?: string | undefined;
  refreshFailed?: { shown: string } | undefined;
  /** "Try again" outside a refreshing block: the page asked again. */
  retry: React.ReactNode;
}) {
  const live = useHomeRefreshState();
  const clock = live ? new Date(live.now) : (now ?? new Date());
  const taken = generatedAt ? Date.parse(generatedAt) : Number.NaN;
  const failedShown =
    refreshFailed ??
    (live?.failed && !Number.isNaN(taken) ? { shown: formatStaffTime(taken) } : undefined);
  const stale = updated ?? (generatedAt ? staleSince(generatedAt, clock) : undefined);
  const lead = caption ? " · " : "";

  if (failedShown) {
    return (
      <>
        {caption}
        <output>
          {lead}Couldn't refresh · showing {failedShown.shown} ·{" "}
          {live ? (
            <StaffButton
              type="button"
              variant="link"
              onClick={live.retry}
              className={`${HOME_RETRY_CLASS} h-auto min-h-0 p-0 align-baseline`}
            >
              Try again
            </StaffButton>
          ) : (
            retry
          )}
        </output>
      </>
    );
  }
  return (
    <>
      {caption}
      {stale ? `${lead}updated ${stale}` : ""}
      {live?.slow ? <span>{stale || caption ? " · " : ""}refreshing</span> : null}
    </>
  );
}
