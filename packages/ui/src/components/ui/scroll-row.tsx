/**
 * @deprecated The scroll row lives in the kit now: import from `lax/scroll-row`. This file only
 * re-exports it under its old names so existing importers keep working.
 */
export {
  FOCUS_RING_ROOM,
  SCROLL_ROW_CURRENT,
  ScrollRow,
  scrollLeftToReveal,
  scrollRowFade,
} from "../../lax/scroll-row.js";
export type { ScrollRowProps } from "../../lax/scroll-row.js";
