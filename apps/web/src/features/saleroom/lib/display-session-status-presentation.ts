/** AV projector session status — high-contrast colors, not marketing StatusBadge registry. */

export type DisplaySessionStatus = "live" | "paused" | "ended" | "standby";

export type DisplayBoardSessionStatus = DisplaySessionStatus | "none" | "pending";

export type DisplaySessionStatusPresentation = {
  label: string;
  className: string;
};

const DISPLAY_STATUS_MAP: Record<DisplaySessionStatus, DisplaySessionStatusPresentation> = {
  live: {
    label: "Live",
    className: "bg-lax-display-good-bg text-lax-display-good-fg border-lax-display-good-line",
  },
  paused: {
    label: "Paused",
    className: "bg-lax-display-warn-bg text-lax-display-warn-fg border-lax-display-warn-line",
  },
  ended: {
    label: "Ended",
    className: "bg-lax-display-fill-10 text-lax-display-fg-70 border-lax-display-line-20",
  },
  standby: {
    label: "Standby",
    className: "bg-lax-display-fill-10 text-lax-display-fg-70 border-lax-display-line-20",
  },
};

function normalizeDisplaySessionStatus(status: DisplayBoardSessionStatus): DisplaySessionStatus {
  if (status === "none" || status === "pending") return "standby";
  return status;
}

export function displaySessionStatusPresentation(
  status: DisplayBoardSessionStatus,
): DisplaySessionStatusPresentation {
  return DISPLAY_STATUS_MAP[normalizeDisplaySessionStatus(status)];
}

/** Leading bid row on the AV board — the display scheme's "good" tone for legibility at distance. */
export const displayLeadingBidRowClassName =
  "motion-safe:animate-artwork-slide-up-fade flex items-center justify-between gap-4 rounded-xl border border-lax-display-good-soft-line bg-lax-display-good-soft-bg px-5 py-4 motion-reduce:animate-none motion-reduce:opacity-100";

export const displayBidRowClassName =
  "motion-safe:animate-artwork-slide-up-fade flex items-center justify-between gap-4 rounded-xl border border-lax-display-line-10 bg-lax-display-inset-40 px-5 py-4 motion-reduce:animate-none motion-reduce:opacity-100";
