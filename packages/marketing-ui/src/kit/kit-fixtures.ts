/**
 * Fictional data for the client kit sheet. Nothing here is a real person, order or address; the
 * links are in-page anchors so a click on the sheet goes nowhere.
 */

export const KIT_NOW = new Date("2026-03-14T15:30:00Z");
export const KIT_ZONE = "Europe/London";

export const KIT_VIEWER = { displayName: "Alex Example", email: "alex@example.com" } as const;

export const KIT_FAMILY_LINKS = [
  { id: "art", label: "lax art", href: "#art", current: false },
  { id: "shop", label: "lax shop", href: "#shop", current: true },
  { id: "bid", label: "lax bid", href: "#bid", current: false },
  { id: "account", label: "lax account", href: "#account", current: false },
] as const;

export const KIT_HELP_LINKS = [
  { label: "Delivery", href: "#delivery" },
  { label: "Returns", href: "#returns" },
  { label: "Help", href: "#help" },
] as const;

export const KIT_NAV_SECTIONS = [
  {
    id: "prints",
    label: "Prints",
    viewAllHref: "#prints",
    viewAllLabel: "View all prints",
    items: [
      { href: "#prints-new", label: "New in" },
      { href: "#prints-framed", label: "Framed" },
      { href: "#prints-unframed", label: "Unframed" },
    ],
  },
  {
    id: "gifts",
    label: "Gifts",
    items: [],
    columns: [
      {
        id: "by-price",
        title: "By price",
        items: [
          { href: "#gifts-under-50", label: "Under £50" },
          { href: "#gifts-under-100", label: "Under £100" },
        ],
      },
      {
        id: "by-occasion",
        title: "By occasion",
        items: [
          { href: "#gifts-birthday", label: "Birthday" },
          { href: "#gifts-home", label: "New home" },
        ],
      },
    ],
  },
] as const;

export const KIT_FOOTER_COLUMNS = [
  {
    id: "shop",
    title: "Shop",
    links: [
      { label: "Prints", href: "#prints" },
      { label: "Gifts", href: "#gifts" },
    ],
  },
  {
    id: "help",
    title: "Help",
    links: [
      { label: "Delivery", href: "#delivery" },
      { label: "Returns", href: "#returns" },
      { label: "Contact us", href: "#contact" },
    ],
  },
  {
    id: "legal",
    title: "Legal",
    links: [
      { label: "Privacy", href: "#privacy" },
      { label: "Terms", href: "#terms" },
    ],
    note: "Sign-in status unavailable",
  },
] as const;

export const KIT_COMPACT_LINKS = [
  { label: "Privacy", href: "#privacy" },
  { label: "Terms", href: "#terms" },
  { label: "Help", href: "#help" },
] as const;

export const KIT_SEARCH_SUGGESTIONS = [
  { label: "Linocut", href: "#search-linocut" },
  { label: "Botanical", href: "#search-botanical" },
] as const;

export const KIT_ACCOUNT_MENU = {
  items: [
    { label: "Your orders", href: "#orders" },
    { label: "Saved items", href: "#saved" },
  ],
  productLinks: [
    { id: "art", label: "lax art", href: "#art", current: false },
    { id: "shop", label: "lax shop", href: "#shop", current: true },
    { id: "bid", label: "lax bid", href: "#bid", current: false },
  ],
  laxAccountHref: "#account",
  logoutHref: "#sign-out",
} as const;
