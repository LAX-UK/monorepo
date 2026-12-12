import { PrivateSalesPage } from "@/components/private-sales/private-sales-page";
import { PRIVATE_SALES_PATH } from "@/lib/marketing/private-sales";
import { loadPageCover } from "@/lib/page-covers/load-page-cover.server";
import { parseEnquiryAbout } from "@/lib/private-sales/enquiry-link";
import { isEnquiryPath } from "@/lib/private-sales/enquiry-values";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForStatic({
  title: "Private sales",
  description:
    "Buy or sell a work privately, outside the auction calendar. A specialist handles every enquiry in confidence.",
  path: PRIVATE_SALES_PATH,
});

export default async function PrivateSalesRoute({
  searchParams,
}: {
  searchParams: Promise<{ path?: string; about?: string | string[] }>;
}) {
  const [{ path, about }, cover] = await Promise.all([
    searchParams,
    loadPageCover("private_sales"),
  ]);
  const jsonLdText = jsonLdScript(
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Selling with LAX Bid", path: "/sell" },
      { name: "Private sales", path: PRIVATE_SALES_PATH },
    ]),
  );
  return (
    <>
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>
      <PrivateSalesPage
        initialPath={isEnquiryPath(path) ? path : "sell"}
        initialAbout={parseEnquiryAbout(about)}
        cover={cover}
      />
    </>
  );
}
