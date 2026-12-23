import type { AccountChrome } from "@/lib/navigation/account-switcher-model";
import {
  type ClientNavScope,
  PERSONAL_NAV_SCOPE,
  getClientMobileTabs,
  getClientNavItems,
  getClientNavSections,
} from "@/lib/navigation/client-nav-model";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  type SellerConnectNavBadgeInput,
  applySellerConnectNavBadges,
} from "./apply-seller-connect-nav-badges";
import type { ShellConfig } from "./contracts";
import { appShellNavItemsToNavItems } from "./nav-adapters";
import { type ShellFrameInput, assembleShellConfig } from "./shell-config-frame";

export type BuildClientShellConfigInput = ShellFrameInput & {
  /** Whose account the client nav is for; defaults to a personal account with no organisations. */
  clientNavScope?: ClientNavScope;
  /** The account in use, its switcher and the header strip. */
  clientAccount?: AccountChrome;
  /** The LAX top bar's links. */
  familyLinks?: readonly LaxFamilyLinkVm[];
  /** Payout setup incomplete while it is required — server-resolved nav badge. */
  sellerConnectNavBadge?: SellerConnectNavBadgeInput | null;
};

/**
 * The client shell's config. It reads only the client menu: the staff menu is a large table that
 * public and account pages must not carry.
 */
export function buildClientShellConfig({
  clientNavScope = PERSONAL_NAV_SCOPE,
  clientAccount,
  familyLinks,
  sellerConnectNavBadge = null,
  ...frame
}: BuildClientShellConfigInput = {}): ShellConfig {
  const badged = (items: Parameters<typeof appShellNavItemsToNavItems>[0]) =>
    applySellerConnectNavBadges(appShellNavItemsToNavItems(items), sellerConnectNavBadge);

  const navItems = getClientNavItems(clientNavScope);
  const mobileItems = getClientMobileTabs(clientNavScope);
  const tabIds = new Set(mobileItems.map((item) => item.id));

  return assembleShellConfig(
    {
      role: "client",
      nav: badged(navItems),
      mobileNav: badged(mobileItems),
      moreSheetNav: badged(navItems.filter((item) => !tabIds.has(item.id) && item.id !== "more")),
      navSections: getClientNavSections(clientNavScope).map((section) => ({
        id: section.id,
        title: section.label,
        items: badged(section.items),
      })),
      ...(clientAccount ? { clientAccount } : {}),
      ...(familyLinks ? { familyLinks } : {}),
    },
    frame,
  );
}
