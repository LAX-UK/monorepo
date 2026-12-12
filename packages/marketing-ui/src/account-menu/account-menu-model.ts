/**
 * The account menu every LAX product shares, as data. It always has the same four sections in the
 * same order: who you are; this product's pages; lax account; Sign out. A product that needs one
 * more section (lax bid's "Switch account") registers a slot here instead of changing the order.
 */

import { LAX_PRODUCT_NAMES } from "@auction/branding";

/** The label of the link to lax account, the same in every product's menu. */
export const LAX_ACCOUNT_MENU_LABEL = LAX_PRODUCT_NAMES.account;

/** The heading over the other LAX products. */
export const ACCOUNT_MENU_PRODUCTS_LABEL = "LAX products";

export type AccountMenuLink = {
  href: string;
  label: string;
  /** Another site (a full URL): drawn as a plain anchor rather than a client-side link. */
  external?: boolean;
};

/** One row of the LAX product directory. */
export type AccountMenuDirectoryLink = {
  id: string;
  href: string;
  label: string;
  /** The product the person is on; it is left out of the list. */
  current?: boolean;
};

export type AccountMenuSectionId =
  | "identity"
  | "product"
  | "directory"
  | "lax-account"
  | "sign-out";

export type AccountMenuSection =
  | { id: "identity"; name: string; email: string }
  | { id: "product"; links: readonly AccountMenuLink[] }
  | { id: "directory"; label: string; links: readonly AccountMenuLink[] }
  | { id: "lax-account"; link: AccountMenuLink }
  | { id: "sign-out"; label: string; href: string };

/** The sections, in the order they are drawn; the directory is left undrawn when empty. */
export const ACCOUNT_MENU_SECTION_ORDER: readonly AccountMenuSectionId[] = [
  "identity",
  "product",
  "directory",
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
  /** The other LAX products (the current one is left out); drawn under "LAX products". */
  directory?: readonly AccountMenuDirectoryLink[];
  /** Where lax account opens (profile, security, addresses for every product). */
  laxAccountHref: string;
  /** Sign out posts a form here. */
  logoutHref: string;
};

/** What the menu draws: a section, or the place a named slot's content goes. */
export type AccountMenuEntry = AccountMenuSection | { id: "slot"; slot: AccountMenuSlotName };

/** Every section, always, in order. An empty product or directory section is kept and left undrawn. */
export function buildAccountMenuSections(input: AccountMenuInput): readonly AccountMenuSection[] {
  const sections: Record<AccountMenuSectionId, AccountMenuSection> = {
    identity: { id: "identity", name: input.displayName.trim(), email: input.email },
    product: { id: "product", links: input.productLinks ?? [] },
    directory: {
      id: "directory",
      label: ACCOUNT_MENU_PRODUCTS_LABEL,
      links: (input.directory ?? [])
        .filter((link) => !link.current)
        .map(({ href, label }) => ({ href, label, external: true })),
    },
    "lax-account": {
      id: "lax-account",
      link: { href: input.laxAccountHref, label: LAX_ACCOUNT_MENU_LABEL, external: true },
    },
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
