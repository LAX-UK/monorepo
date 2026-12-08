import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ArtHubSpotlight } from "./art-hub-spotlight";

vi.mock("@/components/media/art-media-image", () => ({
  ArtMediaImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

const artist = {
  slug: "flora-powers",
  name: "Flora Powers",
  href: "/artists/flora-powers",
  imageUrl: "/p.webp",
  imageAlt: "Portrait of Flora Powers",
  caption: "British",
  intro: "Paints the sea.",
};

const html = () => renderToStaticMarkup(<ArtHubSpotlight artists={[artist]} />);
const linkTag = () => html().match(/<a [^>]*data-card-link[^>]*>/)?.[0] ?? "";

describe("ArtHubSpotlight card link", () => {
  it("has one link, the name, stretched over the card", () => {
    const card = html().split('data-testid="art-hub-spotlight-card"')[1] ?? "";
    expect(card.match(/<a /g)).toHaveLength(1);
    expect(linkTag()).toContain('href="/artists/flora-powers"');
    expect(linkTag()).toContain("after:absolute");
    expect(html()).toContain("has-[[data-card-link]:focus-visible]:outline-ring");
  });

  it("draws the focus ring once, on the card", () => {
    // `art-focus-ring` is unlayered CSS and would beat the card's own ring: a second ring.
    expect(linkTag()).not.toContain("art-focus-ring");
  });

  it("reads the name once: the portrait has no alt inside the card link", () => {
    expect(html()).not.toContain("Portrait of Flora Powers");
  });
});

describe("ArtHubSpotlight without a portrait", () => {
  it("shows the initials on the round hatch", () => {
    const out = renderToStaticMarkup(<ArtHubSpotlight artists={[{ ...artist, imageUrl: null }]} />);
    expect(out).toContain("rounded-full");
    expect(out).toContain(">FP<");
    expect(out).toContain("Image placeholder pattern");
  });
});
