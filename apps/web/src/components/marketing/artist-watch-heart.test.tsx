import { ArtistWatchHeart } from "@/components/marketing/artist-watch-heart";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const client = { follow: vi.fn(), unfollow: vi.fn() };

function renderHeart(watching: boolean) {
  render(
    <ArtistWatchHeart
      artistId="a1"
      artistName="Jane Doe"
      initialWatching={watching}
      isAuthenticated
      loginNextPath="/artists"
      appearance="quiet"
      client={client}
    />,
  );
  return screen.getByRole("button");
}

describe("ArtistWatchHeart quiet appearance", () => {
  it("is an outline heart with no round chrome, as on the lot card line", () => {
    const heart = renderHeart(false);
    expect(heart).toHaveClass("bg-transparent", "border-transparent", "text-on-surface-variant");
    expect(heart).toHaveAccessibleName("Follow Jane Doe");
  });

  it("fills in the product accent when followed, not the error red", () => {
    const heart = renderHeart(true);
    expect(heart).toHaveClass("text-product-accent");
    expect(heart).not.toHaveClass("text-error");
    expect(heart.querySelector("svg")).toHaveClass("fill-current");
  });
});
