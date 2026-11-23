export type ArtAccountLink = { href: string; label: string };

/**
 * Signed-in destinations shared by the desktop account menu and the mobile drawer: lax.art's own
 * data only. The collection is a LAX Account page, reached from the account overview.
 */
export const ART_ACCOUNT_LINKS: readonly ArtAccountLink[] = [
  { href: "/account/enquiries", label: "Enquiries" },
  { href: "/account/favourites", label: "Favourites" },
];

/**
 * lax.art's own pages in the shared account menu: the overview, then the account sections.
 * LAX Account and Sign out follow them.
 */
export function buildArtAccountMenuItems(accountHref: string): ArtAccountLink[] {
  return [{ href: accountHref, label: "My account" }, ...ART_ACCOUNT_LINKS];
}

export type ArtMobileAccountLink = ArtAccountLink & { current: boolean };

/** Drawer account list: the overview first, then the account sections, with the current page marked. */
export function buildArtMobileAccountLinks(
  accountHref: string,
  pathname: string,
): ArtMobileAccountLink[] {
  return buildArtAccountMenuItems(accountHref).map((link, index) => ({
    ...link,
    // The overview is current on its own page only; a section also on the pages below it.
    current: pathname === link.href || (index > 0 && pathname.startsWith(`${link.href}/`)),
  }));
}

export function artAccountDisplayName(displayName: string): string {
  return displayName.trim() || "Signed in";
}

export function artAccountInitials(displayName: string, email: string): string {
  const source = displayName.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}
