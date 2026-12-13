import { withArtistsMenuAside } from "@/components/layout/artists-menu-aside";
import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { utilityNav } from "@/components/layout/header-nav-config";
import type { MenuArtistTile } from "@/lib/marketing/menu-artists";
import type { LaxFamilyLinkVm, LaxProductLinkVm } from "@auction/lax-ecosystem";
import { LaxFamilyBar } from "@auction/marketing-ui/lax-family-bar";
import { BidHeaderLockup } from "./bid-header-lockup";
import { SiteHeaderChrome, type SiteHeaderChromeVariant } from "./site-header-chrome";

type SiteHeaderProps = {
  nav?: MegaMenuSection[];
  chromeVariant?: SiteHeaderChromeVariant;
  laxProductLinks?: LaxProductLinkVm[];
  /** The LAX top bar: the products, then LAX Account. */
  familyLinks?: LaxFamilyLinkVm[];
  /** The artists the Artists panel shows as pictures; none leaves it the plain list. */
  menuArtists?: readonly MenuArtistTile[];
};

/**
 * The Bid header. The parts that only show links and the logo (the LAX top bar and the lockup)
 * are drawn on the server and handed to the interactive bar as slots, so their code is not sent
 * to the browser. They take the header's tone from its `data-header-tone`, which the bar sets as
 * the page scrolls, so no tone has to be passed to them. The Artists panel's picture tiles are
 * drawn here too and handed over as the section's `aside`.
 */
export function SiteHeader({ familyLinks = [], menuArtists = [], nav, ...rest }: SiteHeaderProps) {
  return (
    <SiteHeaderChrome
      {...rest}
      {...(nav ? { nav: withArtistsMenuAside(nav, menuArtists) } : {})}
      familyLinks={familyLinks}
      familyBar={<LaxFamilyBar links={familyLinks} helpLinks={utilityNav} tone="follow-header" />}
      lockup={<BidHeaderLockup />}
    />
  );
}
