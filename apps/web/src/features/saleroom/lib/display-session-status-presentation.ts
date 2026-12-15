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
    className: "bg-lax-success-bg text-lax-success-fg border-lax-success-dot/40",
  },
  paused: {
    label: "Paused",
    className: "bg-lax-warning-bg text-lax-warning-fg border-lax-warning-dot/40",
  },
  ended: {
    label: "Ended",
    className: "bg-lax-pressed text-lax-muted border-lax-line-strong",
  },
  standby: {
    label: "Standby",
    className: "bg-lax-pressed text-lax-muted border-lax-line-strong",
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

/** Leading bid row on the AV board — emerald for legibility at distance. */
export const displayLeadingBidRowClassName =
  "motion-safe:animate-artwork-slide-up-fade flex items-center justify-between gap-4 rounded-xl border border-lax-success-dot/30 bg-lax-success-bg px-5 py-4 motion-reduce:animate-none motion-reduce:opacity-100";

export const displayBidRowClassName =
  "motion-safe:animate-artwork-slide-up-fade flex items-center justify-between gap-4 rounded-xl border border-lax-line bg-lax-canvas/40 px-5 py-4 motion-reduce:animate-none motion-reduce:opacity-100";
