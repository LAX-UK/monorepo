import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingArtistCard } from "./marketing-artist-card.js";

describe("MarketingArtistCard card link", () => {
  function renderCard() {
    return render(
      <MarketingArtistCard
        href="/artists/mara-quill"
        name="Mara Quill"
        portrait={<img src="/p.webp" alt="Portrait of Mara Quill" />}
        action={<button type="button">Follow Mara Quill</button>}
        overlayAction={<button type="button">Watch Mara Quill</button>}
      />,
    );
  }

  it("has one link to the artist, the name, stretched over the card", () => {
    const { container } = renderCard();
    expect(container.querySelectorAll("a")).toHaveLength(1);
    const link = screen.getByRole("link", { name: "Mara Quill" });
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(link.hasAttribute("data-card-link")).toBe(true);
    expect(screen.getByTestId("marketing-artist-card")).toHaveClass(
      "relative",
      "has-[[data-card-link]:focus-visible]:outline-ring",
    );
  });

  it("raises Follow and the watch heart above the layer", () => {
    renderCard();
    for (const name of ["Follow Mara Quill", "Watch Mara Quill"]) {
      expect(screen.getByRole("button", { name }).parentElement).toHaveClass("z-10");
    }
  });

  it("hides the portrait from assistive technology, so the name is read once", () => {
    renderCard();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("stacks a wide action under the name on phones by default (lax.art Follow button)", () => {
    renderCard();
    const row = screen
      .getByRole("button", { name: "Follow Mara Quill" })
      .closest(".justify-between");
    expect(row).toHaveClass("flex-col", "sm:flex-row");
  });

  it("keeps an inline action on the name line at every width (Bid follow heart)", () => {
    render(
      <MarketingArtistCard
        href="/artist/mara-quill"
        name="Mara Quill"
        action={<button type="button">Follow Mara Quill</button>}
        actionPlacement="inline"
      />,
    );
    const row = screen
      .getByRole("button", { name: "Follow Mara Quill" })
      .closest(".justify-between");
    expect(row).not.toHaveClass("flex-col");
  });
});
