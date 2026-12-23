import type { DotStatusPillTone } from "../components/ui/dot-status-pill.js";
import { type StatusPresentation, defineStatusMap } from "../components/ui/status-badge.js";
import { dotToneToBadgeTone } from "../lib/status-presentation-bridge.js";

/**
 * The older dot pill's eleven tones as kit status presentations, so a page that drew a
 * `DotStatusPill` keeps its words and meaning on `StatusBadge`. The tone follows the one bridge
 * between the two vocabularies (`dotToneToBadgeTone`); the cue follows the badge rules: `ring` not
 * started, `dot` in progress, `check` done, `alert` blocked (`live` is the pulsing dot).
 */
export const DOT_PILL_STATUSES: Readonly<Record<DotStatusPillTone, StatusPresentation>> = {
  live: { label: "Live", tone: dotToneToBadgeTone("live"), shape: "dot", live: true },
  sold: { label: "Sold", tone: dotToneToBadgeTone("sold"), shape: "check" },
  public: { label: "Public", tone: dotToneToBadgeTone("public"), shape: "dot" },
  pending: { label: "Pending", tone: dotToneToBadgeTone("pending"), shape: "ring" },
  draft: { label: "Draft", tone: dotToneToBadgeTone("draft"), shape: "ring" },
  warning: { label: "Needs attention", tone: dotToneToBadgeTone("warning"), shape: "alert" },
  critical: { label: "Blocked", tone: dotToneToBadgeTone("critical"), shape: "alert" },
  neutral: { label: "Inactive", tone: dotToneToBadgeTone("neutral"), shape: "ring" },
  info: { label: "In progress", tone: dotToneToBadgeTone("info"), shape: "dot" },
  success: { label: "Done", tone: dotToneToBadgeTone("success"), shape: "check" },
  accent: { label: "Featured", tone: dotToneToBadgeTone("accent"), shape: "dot" },
};

/** The preset as a status map: a dot-pill tone name in, its presentation out. */
export const presentDotPill = defineStatusMap(DOT_PILL_STATUSES);

/**
 * A preset with the caller's words: keeps each tone's colour and cue, replaces the label.
 * `dotPillStatus("sold", "Sold at auction")`.
 */
export function dotPillStatus(tone: DotStatusPillTone, label?: string): StatusPresentation {
  const preset = DOT_PILL_STATUSES[tone];
  return label === undefined ? preset : { ...preset, label };
}
