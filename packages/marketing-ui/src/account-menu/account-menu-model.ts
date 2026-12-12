/**
 * The account menu every LAX product shares, as data. It always has the same four sections in the
 * same order: who you are; this product's pages; lax account; Sign out. A product that needs one
 * more section (lax bid's "Switch account") registers a slot here instead of changing the order.
 */

export type AccountMenuLink = {
  href: string;
  label: string;
  /** Another site (a full URL): drawn as a plain anchor rather than a client-side link. */
  external?: boolean;
};

export type AccountMenuSectionId = "identity" | "product" | "lax-account" | "sign-out";

export type AccountMenuSection =
  | { id: "identity"; name: string; email: string }
  | { id: "product"; links: readonly AccountMenuLink[] }
  | { id: "lax-account"; link: AccountMenuLink }
  | { id: "sign-out"; label: string; href: string };

/** The four sections, in the order they are drawn. */
export const ACCOUNT_MENU_SECTION_ORDER: readonly AccountMenuSectionId[] = [
  "identity",
  "product",
  "lax-account",
  "sign-out",
];

/**
 * Where each named slot sits. Adding a product section is one row here and one node in the
 * component's `slots`; the four sections never move.
 */
export const ACCOUNT_MENU_SLOT_POSITIONS = {
  /** lax bid's account switcher: directly under who you are. */
  "switch-account": "identity",
} as const satisfies Record<string, AccountMenuSectionId>;

export type AccountMenuSlotName = keyof typeof ACCOUNT_MENU_SLOT_POSITIONS;

export const ACCOUNT_MENU_SIGN_OUT_LABEL = "Sign out";

export type AccountMenuInput = {
  displayName: string;
  email: string;
  /** The product's own pages, in order (e.g. Your orders; Enquiries, Favourites). */
  productLinks?: readonly AccountMenuLink[];
  /** Where lax account opens (profile, security, addresses for every product). */
  laxAccount: AccountMenuLink;
  /** Sign out posts a form here. */
  logoutHref: string;
};

/** What the menu draws: a section, or the place a named slot's content goes. */
export type AccountMenuEntry = AccountMenuSection | { id: "slot"; slot: AccountMenuSlotName };

/** The four sections, always, in order. An empty product section is kept and left undrawn. */
export function buildAccountMenuSections(input: AccountMenuInput): readonly AccountMenuSection[] {
  const sections: Record<AccountMenuSectionId, AccountMenuSection> = {
    identity: { id: "identity", name: input.displayName.trim(), email: input.email },
    product: { id: "product", links: input.productLinks ?? [] },
    "lax-account": { id: "lax-account", link: input.laxAccount },
    "sign-out": { id: "sign-out", label: ACCOUNT_MENU_SIGN_OUT_LABEL, href: input.logoutHref },
  };
  return ACCOUNT_MENU_SECTION_ORDER.map((id) => sections[id]);
}

/** Puts each requested slot straight after its section; slots on one section keep request order. */
export function insertAccountMenuSlots(
  sections: readonly AccountMenuSection[],
  slots: readonly AccountMenuSlotName[],
): readonly AccountMenuEntry[] {
  return sections.flatMap<AccountMenuEntry>((section) => [
    section,
    ...slots
      .filter((slot) => ACCOUNT_MENU_SLOT_POSITIONS[slot] === section.id)
      .map((slot) => ({ id: "slot", slot }) as const),
  ]);
}

/** The two lines of the identity block; with no name the email is the name and there is no second line. */
export function accountMenuIdentityLines(
  section: Extract<AccountMenuSection, { id: "identity" }>,
): {
  primary: string;
  secondary: string | null;
} {
  const { name, email } = section;
  return { primary: name || email, secondary: name && email ? email : null };
}
