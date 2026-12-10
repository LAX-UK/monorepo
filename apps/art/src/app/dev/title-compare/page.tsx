import { ArtArtworksLandingHero } from "@/components/dev/legacy-landing-hero";
import { TitleLooksDemo } from "@/components/dev/title-looks-demo";
import { ArtHeroSignal } from "@/components/header/art-hero-signal.client";
import { MarketingPageTitle } from "@auction/marketing-ui";
import { notFound } from "next/navigation";

const HERO = {
  title: "Paintings",
  description: "Oil, acrylic and watercolour, from emerging artists to established names.",
  imageUrl: "/demo/a.jpg",
};

export default async function Page({
  searchParams,
}: { searchParams: Promise<{ which?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.CARD_FIXTURE_REVIEW !== "1") notFound();
  const { which } = await searchParams;
  if (which === "looks") return <TitleLooksDemo />;
  return (
    <>
      {which === "old" ? (
        <ArtArtworksLandingHero hero={HERO} />
      ) : (
        <MarketingPageTitle
          variant="photo"
          title={HERO.title}
          subtitle={HERO.description}
          image={{ src: HERO.imageUrl }}
          priority
          underHeader
          heroSignal={<ArtHeroSignal />}
        />
      )}
      <div className="h-[600px] px-10 py-8 font-body">Page body</div>
    </>
  );
}
