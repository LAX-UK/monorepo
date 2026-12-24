import { SiteHeader } from "@/components/layout/site-header";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { getMarketingMegaMenuSections } from "@/lib/marketing/mega-menu-catalog";
import { selectMenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import type { PageCoverPick } from "@auction/types";
import { notFound } from "next/navigation";

const cover: PageCoverPick = {
  pageKey: "sell",
  imageKey: "/demo/home-lighthouse/fixture-b.jpg",
  width: 1600,
  height: 2000,
  focal: { x: 0.5, y: 0.4 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  alt: null,
};

/**
 * The header with the Sell panel on a fixture cover, for the screenshots: `?state=` is `cover`
 * (the promo tile beside the two link columns) or `none` (no Sell cover, so the plain list).
 * Gated like the other dev pages: a production build answers 404 unless `COVER_FIXTURE_REVIEW=1`.
 * A `.kit.tsx` page, so it is a route only in dev and staff-kit builds and adds nothing to deploy
 * and size builds.
 */
export default async function Page({
  searchParams,
}: { searchParams: Promise<{ state?: string }> }) {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  const { state = "cover" } = await searchParams;
  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <SiteHeader
        nav={getMarketingMegaMenuSections()}
        menuSellPromo={state === "none" ? null : selectMenuSellPromo(cover)}
      />
      <main className="h-[900px]" />
    </div>
  );
}
