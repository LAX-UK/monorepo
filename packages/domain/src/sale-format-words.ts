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
  /** One line on how the sale runs; "{venue}" is the place of a room sale (see `saleFormatOneLine`). */
  oneLine: string;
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
    oneLine: "Timed. Each lot closes at its own time.",
    home: "Online",
    results: "online",
  },
  onsite: {
    label: "In the room",
    title: "Auction in the room",
    icon: "MapPin",
    oneLine:
      "Live with an auctioneer in {venue}. Bid in person, by telephone or with an absentee bid.",
    home: "In the room",
    results: "in the room",
  },
  hybrid: {
    label: "In the room and online",
    title: "Auction in the room and online",
    icon: "MapPin",
    oneLine:
      "Live with an auctioneer in {venue}. Bid in the room, or live online as each lot is offered.",
    home: "In the room and online",
    results: "in the room and online",
  },
};

/** The home rows' format line: "Online", "In the room and online", "In the room · London". */
export function saleFormatHomeLine(mode: SaleDeliveryMode, place?: string | null): string {
  const line = SALE_FORMAT_WORDS[mode].home;
  const where = place?.trim();
  return mode === "onsite" && where ? `${line} · ${where}` : line;
}

const VENUE_PHRASE = " in {venue}";

/** A format's one line, naming the venue of a room sale; with no venue it reads without the place. */
export function saleFormatOneLine(mode: SaleDeliveryMode, venue?: string | null): string {
  const where = venue?.trim();
  return SALE_FORMAT_WORDS[mode].oneLine.replace(VENUE_PHRASE, where ? ` in ${where}` : "");
}
