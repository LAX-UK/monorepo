/**
 * @deprecated The status badge lives in the kit now: import from `@auction/ui/lax/status-badge`.
 * This file only re-exports it under its old names so existing importers keep working.
 */
export {
  MappedStatusBadge,
  STATUS_BADGE_DEFAULT_SHAPE,
  STATUS_BADGE_TONE_CLASSES,
  StatusBadge,
  defineStatusMap,
  humanizeStatus,
  statusBadgeVariants,
} from "../../lax/status-badge.js";
export type {
  StatusBadgeProps,
  StatusBadgeShape,
  StatusBadgeTone,
  StatusPresentation,
} from "../../lax/status-badge.js";
