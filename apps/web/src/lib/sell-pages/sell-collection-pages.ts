/** The two ways of selling that are not a kind of work: the line under the tiles on /sell links to them. */
export const SELL_COLLECTION_PAGES = [
  { id: "estate", label: "estates and collections", href: "/sell/estate" },
  { id: "corporate", label: "corporate disposals", href: "/sell/corporate" },
] as const;
