import { ArtHeroSignal } from "@/components/header/art-hero-signal.client";
import { MarketingPageTitle } from "@auction/marketing-ui";

export default function Page() {
  return (
    <>
      <MarketingPageTitle
        variant="photo"
        title="Paintings"
        subtitle="Oil, acrylic and watercolour, from emerging artists to established names."
        image={{ src: "/demo/a.jpg" }}
        priority
        underHeader
        heroSignal={<ArtHeroSignal />}
      />
      <div className="h-[600px] px-10 py-8 font-body">Page body</div>
    </>
  );
}
