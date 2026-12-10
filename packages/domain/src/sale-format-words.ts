import type { SaleDeliveryMode } from "@auction/types";

export type SaleFormatIcon = "Laptop" | "MapPin";

/**
 * Every wording of a sale's format, by where it is read. One entry per format, so a format is
 * renamed in one place; a surface asks for the role it shows and never writes the word itself.
 */
export type SaleFormatWords = {
  /** Format line, calendar chips and filter option. */
  label: string;
  /** Help popover title and calendar row title. */
  title: string;
  icon: SaleFormatIcon;
  /** The home cover's format line. */
  cover: string;
  /** Mid-sentence on the results page: "in the room". */
  results: string;
  /** Staff lists and the staff sale pills. */
  staff: string;
  /** Staff sale form: the format option. */
  staffOption: string;
  /** Staff sale setup: the format with how bidding works. */
  staffSetup: string;
};

export const SALE_FORMAT_WORDS: Readonly<Record<SaleDeliveryMode, SaleFormatWords>> = {
  online: {
    label: "Online",
    title: "Online auction",
    icon: "Laptop",
    cover: "Online, timed",
    results: "online",
    staff: "Online",
    staffOption: "Online, timed",
    staffSetup: "Online (interactive bidding)",
  },
  onsite: {
    label: "In-person",
    title: "In-person auction",
    icon: "MapPin",
    cover: "In the room",
    results: "in the room",
    staff: "Onsite",
    staffOption: "Live in the saleroom",
    staffSetup: "Onsite (read-only marketing)",
  },
  hybrid: {
    label: "Hybrid",
    title: "Hybrid auction",
    icon: "Laptop",
    cover: "In the room and online",
    results: "online and in the room",
    staff: "Hybrid",
    staffOption: "Hybrid, in the room and online",
    staffSetup: "Hybrid (in-room + live online bidding)",
  },
};

/** The home rows' format line: "Online", "Online and in the room", "In the room, London". */
export function saleFormatHomeLine(mode: SaleDeliveryMode, place?: string | null): string {
  if (mode === "online") return SALE_FORMAT_WORDS.online.label;
  if (mode === "hybrid") return "Online and in the room";
  const where = place?.trim();
  return where ? `In the room, ${where}` : "In the room";
}
