import { ShopHomePage } from "@/components/shop-home-page";
import { shopPageTitle } from "@/lib/shop-page-title";
import { MARKETING_CATALOG_PT } from "@auction/branding";
import { cn } from "@auction/ui";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: shopPageTitle("Limited editions and prints"),
  description:
    "Limited-edition prints with the edition size stated on every work. Prices include VAT.",
  alternates: { canonical: "/" },
};

export default async function ShopHomePageRoute() {
  return (
    <main
      id={MAIN_ID}
      tabIndex={-1}
      className={cn("shop-home shop-home--marketing", MARKETING_CATALOG_PT)}
    >
      <ShopHomePage />
    </main>
  );
}
