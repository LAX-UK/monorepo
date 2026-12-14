import type { SaleDeliveryMode } from "@auction/types";

/** How staff screens word a sale's format. Kept apart from the public words so pages bidders load do not carry them. */
export type SaleFormatStaffWords = {
  /** Staff lists and the staff sale pills. */
  staff: string;
  /** Staff sale form: the format option. */
  staffOption: string;
  /** Staff sale setup: the format with how bidding works. */
  staffSetup: string;
};

export const SALE_FORMAT_STAFF_WORDS: Readonly<Record<SaleDeliveryMode, SaleFormatStaffWords>> = {
  online: {
    staff: "Online",
    staffOption: "Online, timed",
    staffSetup: "Online (interactive bidding)",
  },
  onsite: {
    staff: "Onsite",
    staffOption: "Live in the saleroom",
    staffSetup: "Onsite (read-only marketing)",
  },
  hybrid: {
    staff: "Hybrid",
    staffOption: "Hybrid, in the room and online",
    staffSetup: "Hybrid (in-room + live online bidding)",
  },
};
