/**
 * The keyboard half of the viewer's gesture table, as data. One row per key, with what it does
 * while the picture is fitted and while it is zoomed; a key with no entry for a state does
 * nothing there. Escape is not in the table: the dialog closes on it, always.
 */

export type ViewerAction =
  | { type: "previous" }
  | { type: "next" }
  | { type: "first" }
  | { type: "last" }
  /** Move the view by this many steps (-1, 0 or 1 on each axis) of a tenth of its size. */
  | { type: "pan"; x: -1 | 0 | 1; y: -1 | 0 | 1 }
  | { type: "zoom-in" }
  | { type: "zoom-out" }
  | { type: "fit" };

type KeyRow = { fitted?: ViewerAction; zoomed?: ViewerAction };

const zoomIn: KeyRow = { fitted: { type: "zoom-in" }, zoomed: { type: "zoom-in" } };
const zoomOut: KeyRow = { fitted: { type: "zoom-out" }, zoomed: { type: "zoom-out" } };

export const VIEWER_KEYMAP: Readonly<Record<string, KeyRow>> = {
  ArrowLeft: { fitted: { type: "previous" }, zoomed: { type: "pan", x: -1, y: 0 } },
  ArrowRight: { fitted: { type: "next" }, zoomed: { type: "pan", x: 1, y: 0 } },
  ArrowUp: { zoomed: { type: "pan", x: 0, y: -1 } },
  ArrowDown: { zoomed: { type: "pan", x: 0, y: 1 } },
  "+": zoomIn,
  "=": zoomIn,
  "-": zoomOut,
  _: zoomOut,
  "0": { fitted: { type: "fit" }, zoomed: { type: "fit" } },
  Home: { fitted: { type: "first" }, zoomed: { type: "first" } },
  End: { fitted: { type: "last" }, zoomed: { type: "last" } },
};

export function resolveViewerKey(key: string, zoomed: boolean): ViewerAction | null {
  const row = VIEWER_KEYMAP[key];
  if (!row) return null;
  return (zoomed ? row.zoomed : row.fitted) ?? null;
}

/** Keys that act on the pictures, which a strip of thumbnails answers itself while it has focus. */
export const STRIP_OWN_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
]);

/** Where a Previous or Next press lands among `count` pictures, looping at either end. */
export function loopIndex(index: number, count: number, step: -1 | 1): number {
  if (count <= 0) return 0;
  return (index + step + count) % count;
}
