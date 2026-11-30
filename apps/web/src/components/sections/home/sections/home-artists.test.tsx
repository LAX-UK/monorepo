import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeArtistsSection } from "./home-artists";

const artist = (
  id: string,
  over: Partial<Parameters<typeof HomeArtistsSection>[0]["artists"][number]> = {},
) => ({
  id,
  name: `Artist ${id}`,
  href: `/artists/${id}`,
  facts: null,
  caption: null,
  portraitUrl: null,
  workImageUrl: null,
  ...over,
});

describe("HomeArtistsSection", () => {
  it("shows a work by the artist first, and the portrait only when there is no work", () => {
    render(
      <HomeArtistsSection
        artists={[
          artist("a", { portraitUrl: "/portrait-a.jpg", workImageUrl: "/work-a.jpg" }),
          artist("b", { portraitUrl: "/portrait-b.jpg" }),
          artist("c", { workImageUrl: "/work-c.jpg" }),
        ]}
      />,
    );
    const sources = Array.from(document.querySelectorAll("img")).map(
      (img) => img.getAttribute("src") ?? "",
    );
    expect(sources.some((src) => src.includes("work-a"))).toBe(true);
    expect(sources.some((src) => src.includes("portrait-a"))).toBe(false);
    expect(sources.some((src) => src.includes("portrait-b"))).toBe(true);
    expect(sources.some((src) => src.includes("work-c"))).toBe(true);
    expect(screen.getByRole("heading", { name: "Artist a" })).toBeTruthy();
  });
});
