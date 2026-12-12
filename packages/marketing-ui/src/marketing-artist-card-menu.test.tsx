import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingArtistCard, type MarketingArtistCardProps } from "./marketing-artist-card.js";

function renderMenuCard(props: Partial<MarketingArtistCardProps> = {}) {
  return render(
    <MarketingArtistCard
      density="menu"
      href="/artists/mara-quill"
      name="Mara Quill"
      facts="Swiss · b. 1956"
      linkAttributes={{ "data-megamenu-link": "" }}
      {...props}
    />,
  );
}

describe("MarketingArtistCard menu density", () => {
  it("is a fixed 152px tile with a 4:5 picture, the name as a plain link and one muted line", () => {
    const { container } = renderMenuCard({ portrait: <img src="/p.webp" alt="" /> });
    expect(screen.getByTestId("marketing-artist-card")).toHaveClass("w-[152px]");
    expect(screen.queryByRole("heading")).toBeNull();
    const link = screen.getByRole("link", { name: "Mara Quill" });
    expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    expect(link.parentElement).toHaveClass("text-sm", "leading-5", "font-medium");
    expect(screen.getByText("Swiss · b. 1956")).toHaveClass(
      "line-clamp-1",
      "text-xs",
      "text-on-surface-variant",
    );
    expect(container.querySelector(".aspect-\\[4\\/5\\]")).not.toBeNull();
  });

  it("shows the established hatched placeholder with initials when there is no picture", () => {
    renderMenuCard();
    expect(screen.getByText("MQ")).toBeInTheDocument();
  });

  it("shows a work whole on the mat, hidden from assistive technology", () => {
    const { container } = renderMenuCard({ work: <img src="/w.webp" alt="A work" /> });
    expect(container.querySelector(".marketing-work-mat")).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("leaves the default and compact densities as they were", () => {
    const { rerender } = render(
      <MarketingArtistCard href="/a" name="Mara Quill" facts="British" />,
    );
    expect(screen.getByRole("heading", { level: 2 })).toHaveClass(
      "font-headline",
      "text-base",
      "md:text-lg",
    );
    expect(screen.getByTestId("marketing-artist-card")).not.toHaveClass("w-[152px]");
    rerender(<MarketingArtistCard href="/a" name="Mara Quill" density="compact" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveClass("text-sm", "leading-5");
  });
});
