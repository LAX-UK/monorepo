import { ArtArtworksLandingHero } from "@/components/dev/legacy-landing-hero";

export default function Page() {
  return (
    <>
      <ArtArtworksLandingHero
        hero={{
          title: "Paintings",
          description: "Oil, acrylic and watercolour, from emerging artists to established names.",
          imageUrl: "/demo/a.jpg",
        }}
      />
      <div className="h-[600px] px-10 py-8 font-body">Page body</div>
    </>
  );
}
