import { ArtArtworkCard } from "@/components/catalogue/art-artwork-card";
import type { CatalogueArtworkCardVm } from "@/lib/catalogue/catalogue-artwork-card.vm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Artwork card on fixture data",
  robots: { index: false, follow: false },
};

const CARD: CatalogueArtworkCardVm = {
  slug: "harbour-light",
  // The card opens this same page with `?opened=artwork`, so the browser test needs no artwork page.
  href: "/dev/work-card?opened=artwork",
  title: "Harbour Light",
  artistName: "Mara Quill",
  artistHref: "/dev/work-card?opened=artist",
  imageUrl: "/art/home/hero-gallery.webp",
  imageAlt: "",
  metaLine: "2021 · Oil on linen · 90 × 120 cm",
  priceLabel: "£4,800",
  enquireHref: "/dev/work-card?opened=enquire",
  saved: false,
};

/**
 * The lax.art artwork card on fixture data, for the browser test and the screenshots. Development
 * and test runs only: a production build answers 404 unless started with `CARD_FIXTURE_REVIEW=1`.
 */
export default function WorkCardFixturePage() {
  if (process.env.NODE_ENV === "production" && process.env.CARD_FIXTURE_REVIEW !== "1") notFound();
  return (
    <main className="min-h-dvh bg-surface px-4 pb-8 pt-28 text-on-surface md:px-8">
      <div className="mx-auto max-w-[22rem]">
        <ArtArtworkCard
          card={CARD}
          favoriteAuth={{ signedIn: false, loginHref: "/login?next=/dev/work-card" }}
        />
      </div>
    </main>
  );
}
