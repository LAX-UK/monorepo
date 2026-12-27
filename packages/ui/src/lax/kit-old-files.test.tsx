import { describe, expect, it } from "vitest";
import * as legacyIllustration from "../components/ui/lax-illustration.js";
import * as legacyScrollRow from "../components/ui/scroll-row.js";
import * as legacyToaster from "../components/ui/sonner.js";
import * as legacyStatusBadge from "../components/ui/status-badge.js";
import * as legacySwitch from "../components/ui/switch.js";
import * as legacyToggleGroup from "../components/ui/toggle-group.js";
import * as illustration from "./illustration.js";
import * as scrollRow from "./scroll-row.js";
import * as statusBadge from "./status-badge.js";
import * as switchPrimitive from "./switch-primitive.js";
import * as toasterPrimitive from "./toaster-primitive.js";
import * as toggleGroup from "./toggle-group-primitives.js";

/** The old component files only re-export the kit's; every name they had must still be there. */
const PAIRS = [
  ["switch", legacySwitch, switchPrimitive, ["Switch"]],
  ["toggle-group", legacyToggleGroup, toggleGroup, ["ToggleGroup", "ToggleGroupItem"]],
  [
    "scroll-row",
    legacyScrollRow,
    scrollRow,
    ["FOCUS_RING_ROOM", "SCROLL_ROW_CURRENT", "ScrollRow", "scrollLeftToReveal", "scrollRowFade"],
  ],
  ["sonner", legacyToaster, toasterPrimitive, ["TOAST_SUCCESS_COLOURS", "Toaster"]],
  [
    "lax-illustration",
    legacyIllustration,
    illustration,
    ["LAX_ILLUSTRATION_NAMES", "LaxIllustration"],
  ],
  [
    "status-badge",
    legacyStatusBadge,
    statusBadge,
    [
      "MappedStatusBadge",
      "STATUS_BADGE_DEFAULT_SHAPE",
      "STATUS_BADGE_TONE_CLASSES",
      "StatusBadge",
      "defineStatusMap",
      "humanizeStatus",
      "statusBadgeVariants",
    ],
  ],
] as const;

describe("old component files", () => {
  for (const [file, legacy, kit, names] of PAIRS) {
    it(`${file} still exports the same names, as the kit's own`, () => {
      const legacyNames = Object.keys(legacy).sort();
      expect(legacyNames).toEqual([...names].sort());
      for (const name of names) {
        expect((legacy as Record<string, unknown>)[name]).toBe(
          (kit as Record<string, unknown>)[name],
        );
      }
    });
  }
});
