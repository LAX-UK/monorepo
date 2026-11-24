import { ShopEditionCard } from "@/components/catalogue/shop-edition-card";
import type { EditionCardVm } from "@/lib/catalogue/edition-card.vm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Edition card on fixture data",
  robots: { index: false, follow: false },
};

const CARD: EditionCardVm = {
  slug: "warm-basket",
  // The card opens this same page with `?opened=edition`, so the browser test needs no edition page.
  href: "/dev/work-card?opened=edition",
  title: "Warm Basket",
  artistName: "Elias Hart",
  artistHref: "/dev/work-card?opened=artist",
  imageUrl: "/shop/home/artwork-warm-basket.webp",
  imageAlt: "",
  factsLine: "Giclée print · Edition of 30 · Hand-signed",
  priceLabel: "From £95 · 3 versions",
  versionCount: 3,
  status: { kind: "new", label: "New" },
};

/**
 * The Shop edition card on fixture data, for the browser test and the screenshots. Development
 * and test runs only: a production build answers 404 unless started with `CARD_FIXTURE_REVIEW=1`.
 */
export default function WorkCardFixturePage() {
  if (process.env.NODE_ENV === "production" && process.env.CARD_FIXTURE_REVIEW !== "1") notFound();
  return (
    <main className="min-h-dvh bg-surface px-4 pb-8 pt-28 text-on-surface md:px-8">
      <div className="mx-auto max-w-[22rem]">
        <ShopEditionCard card={CARD} />
      </div>
    </main>
  );
}
