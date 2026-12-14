import type { KeyboardEvent } from "react";
import type { ZoomPanApi } from "./use-zoom-pan.js";
import { STRIP_OWN_KEYS, type ViewerAction, resolveViewerKey } from "./viewer-keymap.js";

/** Targets that keep their own keys: a video's controls, and any text field. */
const OWN_KEYS = "video, input, textarea, select, [contenteditable='true']";

export type ViewerKeyContext = {
  count: number;
  api: ZoomPanApi | null;
  previous: () => void;
  next: () => void;
  first: () => void;
  last: () => void;
};

type Performers = {
  [T in ViewerAction["type"]]: (
    action: Extract<ViewerAction, { type: T }>,
    context: ViewerKeyContext,
  ) => void;
};

/** What each action does, one entry per action type. */
const PERFORM: Performers = {
  previous: (_action, context) => context.previous(),
  next: (_action, context) => context.next(),
  first: (_action, context) => context.first(),
  last: (_action, context) => context.last(),
  pan: (action, context) => context.api?.pan(action.x, action.y),
  "zoom-in": (_action, context) => context.api?.step(1),
  "zoom-out": (_action, context) => context.api?.step(-1),
  fit: (_action, context) => context.api?.fit(),
};

function perform(action: ViewerAction, context: ViewerKeyContext): void {
  (PERFORM[action.type] as (a: ViewerAction, c: ViewerKeyContext) => void)(action, context);
}

/**
 * Applies the gesture table's keys to a key press inside the viewer. Escape is never handled
 * here, so the dialog always closes on it; a video's controls and a focused strip keep the keys
 * that are theirs.
 */
export function handleViewerKeyDown(event: KeyboardEvent, context: ViewerKeyContext): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(OWN_KEYS)) return;
  if (STRIP_OWN_KEYS.has(event.key) && target?.closest("[data-viewer-strip]")) return;
  const action = resolveViewerKey(event.key, context.api?.isZoomed() ?? false);
  if (!action) return;
  // One picture has nothing to move between.
  if (context.count < 2 && ["previous", "next", "first", "last"].includes(action.type)) return;
  event.preventDefault();
  perform(action, context);
}
