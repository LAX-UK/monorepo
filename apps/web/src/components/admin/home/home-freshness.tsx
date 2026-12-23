import { formatStaffTime } from "@auction/staff-ui";
import type * as React from "react";

/**
 * How fresh a block's figures are (H25). Freshness itself (refreshing on focus, every five
 * minutes) arrives with the refresh work; a block already knows how to say it.
 */
export type HomeFreshness = {
  /** "14:30": shown as "· updated 14:30" once the figures are more than a minute old. */
  updated?: string;
  /** A refresh failed: the figures stay, with "Couldn't refresh · showing 14:25 · Try again". */
  refreshFailed?: { shown: string };
  /** A new period is loading: the old figures stay at 60% and the block is busy. */
  busy?: boolean;
};

const STALE_AFTER_MS = 60_000;

/** The time to show as "updated", or undefined while the figures are less than a minute old. */
export function staleSince(generatedAt: string, now: Date): string | undefined {
  const generated = Date.parse(generatedAt);
  if (Number.isNaN(generated) || now.getTime() - generated <= STALE_AFTER_MS) return undefined;
  return formatStaffTime(generated);
}

/** A caption with its freshness after it, as the chart cards write it. */
export function HomeFreshnessCaption({
  caption,
  updated,
  refreshFailed,
  retry,
}: {
  caption: React.ReactNode;
  updated?: string | undefined;
  refreshFailed?: { shown: string } | undefined;
  retry: React.ReactNode;
}) {
  if (refreshFailed) {
    return (
      <>
        {caption}
        <output>
          {caption ? " · " : ""}
          Couldn't refresh · showing {refreshFailed.shown} · {retry}
        </output>
      </>
    );
  }
  if (updated) {
    return (
      <>
        {caption}
        {caption ? " · " : ""}updated {updated}
      </>
    );
  }
  return <>{caption}</>;
}
