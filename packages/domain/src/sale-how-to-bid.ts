import type { SaleDeliveryMode } from "@auction/types";
import { SALE_FORMAT_WORDS } from "./sale-format-words.js";
import { SALE_PLATFORM_WORDS } from "./sale-platform-words.js";

/** The two ways to bid the calendar filter offers; a sale in the room and online is both. */
export type HowToBid = Extract<SaleDeliveryMode, "online" | "onsite">;

export const HOW_TO_BID_OPTIONS: readonly HowToBid[] = ["online", "onsite"];

/** The calendar filter's words: one group, a line saying how the options overlap, a note on an option. */
export const SALE_HOW_TO_BID_WORDS = {
  title: "How you can bid",
  helper: "Sales in the room and online appear under both.",
  options: {
    online: {
      label: SALE_FORMAT_WORDS.online.label,
      note: `Includes sales on ${SALE_PLATFORM_WORDS.atg.name}`,
    },
    onsite: { label: SALE_FORMAT_WORDS.onsite.label, note: null },
  },
} as const;
