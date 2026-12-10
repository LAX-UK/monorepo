import type { SaleDeliveryMode } from "@auction/types";

export type SaleFormatIcon = "Laptop" | "MapPin";

/**
 * Every public wording of a sale's format, by where it is read (staff wordings are in
 * `sale-format-staff-words`, so public pages do not carry them). One entry per format, so a format is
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
  /** The home rows' format line; a room sale adds its place after it. */
  home: string;
  /** Mid-sentence on the results page: "in the room". */
  results: string;
};

export const SALE_FORMAT_WORDS: Readonly<Record<SaleDeliveryMode, SaleFormatWords>> = {
  online: {
    label: "Online",
    title: "Online auction",
    icon: "Laptop",
    cover: "Online, timed",
    home: "Online",
    results: "online",
  },
  onsite: {
    label: "In the room",
    title: "Auction in the room",
    icon: "MapPin",
    cover: "In the room",
    home: "In the room",
    results: "in the room",
  },
  hybrid: {
    label: "In the room and online",
    title: "Auction in the room and online",
    icon: "MapPin",
    cover: "In the room and online",
    home: "In the room and online",
    results: "in the room and online",
  },
};

/** The home rows' format line: "Online", "In the room and online", "In the room, London". */
export function saleFormatHomeLine(mode: SaleDeliveryMode, place?: string | null): string {
  const line = SALE_FORMAT_WORDS[mode].home;
  const where = place?.trim();
  return mode === "onsite" && where ? `${line}, ${where}` : line;
}
