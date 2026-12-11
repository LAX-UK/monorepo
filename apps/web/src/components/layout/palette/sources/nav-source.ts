import type { PaletteItem, PaletteSection } from "@/components/layout/palette/types";
import type { SessionUser } from "@/lib/data/contracts";
import { VISITOR_ALERTS_HREF } from "@/lib/marketing/mega-menu-catalog";
import {
  NO_NAV_ACTIVITY,
  type NavActivity,
  type NavActivityKey,
} from "@/lib/marketing/nav-activity";
import { PRIVATE_SALES_PATH } from "@/lib/marketing/private-sales";
import { bidSettingsHref } from "@/lib/navigation/settings-links";
import { buildClientPaletteSections } from "@/lib/shell/client-nav-palette";

type MarketingPaletteLink = PaletteItem & { requires?: NavActivityKey };

/** The public pages, in the order the main navigation lists them. */
function buildMarketingSections(activity: NavActivity, signedIn: boolean): PaletteSection[] {
  const links: MarketingPaletteLink[] = [
    {
      id: "m-live",
      href: "/sales?tab=live",
      label: "Live now",
      kind: "page",
      requires: "liveSales",
    },
    {
      id: "m-ending-soon",
      href: "/search?ending=24h",
      label: "Ending soon",
      kind: "page",
      requires: "endingSoon",
    },
    {
      id: "m-upcoming",
      href: "/sales",
      label: "Upcoming auctions",
      hint: "Auctions",
      kind: "page",
    },
    { id: "m-results", href: "/results", label: "Results", kind: "page" },
    { id: "m-artists", href: "/artists", label: "Browse artists", kind: "page" },
    { id: "m-search", href: "/search", label: "Search lots", kind: "page" },
    { id: "m-sell", href: "/sell", label: "Sell with LAX", hint: "Sell", kind: "page" },
    {
      id: "m-private-sales",
      href: PRIVATE_SALES_PATH,
      label: "Private sales",
      hint: "Sell",
      kind: "page",
    },
    {
      id: "m-alerts",
      href: signedIn ? bidSettingsHref("alerts") : VISITOR_ALERTS_HREF,
      label: "Auction alerts",
      kind: "page",
    },
  ];
  const items = links
    .filter((link) => link.requires === undefined || activity[link.requires])
    .map(({ requires: _requires, ...item }) => item);
  return [{ id: "pages", heading: "Pages", items }];
}

function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const t = query.trim().toLowerCase();
  if (!t) return items;
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(t) ||
      (item.hint?.toLowerCase().includes(t) ?? false) ||
      (item.keywords?.toLowerCase().includes(t) ?? false),
  );
}

export function buildNavPaletteSections(
  variant: "marketing" | "dashboard",
  query: string,
  sessionUser?: SessionUser | null,
  orgModuleEnabled = true,
  navActivity: NavActivity = NO_NAV_ACTIVITY,
): PaletteSection[] {
  const base =
    variant === "dashboard"
      ? buildClientPaletteSections(orgModuleEnabled)
      : buildMarketingSections(navActivity, sessionUser != null);
  const out: PaletteSection[] = [];
  for (const sec of base) {
    const items = filterItems(sec.items, query);
    if (items.length > 0) out.push({ ...sec, items });
  }
  return out;
}
