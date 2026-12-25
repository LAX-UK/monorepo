import { withArtistsMenuAside } from "@/components/layout/artists-menu-aside";
import { withAuctionsMenuAside } from "@/components/layout/auctions-menu-aside";
import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { utilityNav } from "@/components/layout/header-nav-config";
import { withResultsMenuAside } from "@/components/layout/results-menu-aside";
import { withSellMenuAside } from "@/components/layout/sell-menu-aside";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import type { MenuAuctions } from "@/lib/marketing/menu-auctions";
import type { MenuResults } from "@/lib/marketing/menu-results";
import type { MenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import type { LaxFamilyLinkVm, LaxProductLinkVm } from "@auction/lax-ecosystem";
import { LaxFamilyBar } from "@auction/marketing-ui/lax-family-bar";
import { BidHeaderLockup } from "./bid-header-lockup";
import { SiteHeaderChrome, type SiteHeaderChromeVariant } from "./site-header-chrome";

type SiteHeaderProps = {
  nav?: MegaMenuSection[];
  chromeVariant?: SiteHeaderChromeVariant;
  laxProductLinks?: LaxProductLinkVm[];
  /** The LAX top bar: the products, then lax account. */
  familyLinks?: LaxFamilyLinkVm[];
  /** The artists the Artists panel shows as pictures; none leaves it the plain list. */
  menuArtists?: readonly MenuArtistTile[];
  /** The sales the Auctions panel shows as pictures; none leaves it the plain list. */
  menuAuctions?: MenuAuctions | null;
  /** The finished sales the Results panel shows as pictures; none leaves Results a plain link. */
  menuResults?: MenuResults | null;
  /** The promo tile beside the Sell links; none leaves Sell the plain list. */
  menuSellPromo?: MenuSellPromo | null;
};

/**
 * The Bid header. The parts that only show links and the logo (the LAX top bar and the lockup)
 * are drawn on the server and handed to the interactive bar as slots, so their code is not sent
 * to the browser. They take the header's tone from its `data-header-tone`, which the bar sets as
 * the page scrolls, so no tone has to be passed to them. The picture tiles of the Artists, Auctions
 * and Results panels and the Sell panel's promo are drawn here too and handed over as each
 * section's `aside`.
 */
export function SiteHeader({
  familyLinks = [],
  menuArtists = [],
  menuAuctions = null,
  menuResults = null,
  menuSellPromo = null,
  nav,
  ...rest
}: SiteHeaderProps) {
  return (
    <SiteHeaderChrome
      {...rest}
      {...(nav
        ? {
            nav: withSellMenuAside(
              withResultsMenuAside(
                withAuctionsMenuAside(withArtistsMenuAside(nav, menuArtists), menuAuctions),
                menuResults,
              ),
              menuSellPromo,
            ),
          }
        : {})}
      familyLinks={familyLinks}
      familyBar={<LaxFamilyBar links={familyLinks} helpLinks={utilityNav} tone="follow-header" />}
      lockup={<BidHeaderLockup />}
    />
  );
}
