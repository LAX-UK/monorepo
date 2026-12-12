import { SellLandingView } from "@/components/marketing/sell/sell-landing-view";
import { SellLegacyAnchorRedirect } from "@/components/marketing/sell/sell-legacy-anchor-redirect";
import { SITE_SEO_NAME } from "@/lib/brand";
import { getLotMediaTreatments } from "@/lib/departments/lot-media-treatments.server";
import { loadRecentlySold } from "@/lib/marketing/load-recently-sold";
import { SELL_FAQ_ITEMS } from "@/lib/marketing/sell-faq-items";
import { SELL_HERO_TITLE } from "@/lib/marketing/sell-landing";
import { loadDepartmentPictures } from "@/lib/sell-pages/load-department-pictures.server";
import { loadSellCover } from "@/lib/sell-pages/load-sell-cover.server";
import { sellDepartmentTiles } from "@/lib/sell-pages/sell-tiles";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForStatic({
  title: SELL_HERO_TITLE,
  description: `Sell with ${SITE_SEO_NAME}: free valuations from our specialists, no obligation to sell, and a payout after the buyer has paid.`,
  path: "/sell",
});

export default async function SellPage() {
  const sold = loadRecentlySold().then((result) => (result.ok ? result.value : []));
  const [recentlySold, treatments, pictures, cover] = await Promise.all([
    sold,
    getLotMediaTreatments(),
    loadDepartmentPictures(),
    loadSellCover(sold, SELL_HERO_TITLE),
  ]);
  const jsonLdText = jsonLdScript(
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Sell", path: "/sell" },
    ]),
  );

  return (
    <>
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>
      <SellLegacyAnchorRedirect />
      <SellLandingView
        cover={cover}
        tiles={sellDepartmentTiles(pictures.ok ? pictures.value : {})}
        recentlySold={recentlySold}
        treatments={treatments}
        faqItems={SELL_FAQ_ITEMS}
      />
    </>
  );
}
