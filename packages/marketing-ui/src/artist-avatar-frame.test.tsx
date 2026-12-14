import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArtistAvatarFrame } from "./artist-avatar-frame.js";

describe("ArtistAvatarFrame", () => {
  it("draws the hatch in a circle with the artist's initials when there is no portrait", () => {
    const { container } = render(<ArtistAvatarFrame name="Ada Lane" className="size-14" />);
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(screen.getByRole("img", { hidden: true }).className).toContain("rounded-full");
    expect(container.firstElementChild?.className).toContain("size-14");
  });

  it("shows the portrait in place of the placeholder", () => {
    const { container } = render(
      <ArtistAvatarFrame name="Ada Lane" portrait={<span>portrait</span>} />,
    );
    expect(screen.getByText("portrait")).toBeInTheDocument();
    expect(container.querySelector("svg pattern")).toBeNull();
  });

  it("is decorative: the artist's name is carried by the link beside it", () => {
    const { container } = render(<ArtistAvatarFrame name="Ada Lane" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});
