import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArtistWorkMat } from "./artist-work-mat";

describe("ArtistWorkMat", () => {
  it("shows the work whole on the shared work mat, named as a work", () => {
    const { container } = render(
      <ArtistWorkMat src="https://img/work.jpg" alt="Work by Henry Lisle" sizes="18rem" />,
    );
    expect(container.firstElementChild).toHaveClass("marketing-work-mat");
    const img = screen.getByRole("img", { name: "Work by Henry Lisle" });
    expect(img).toHaveClass("object-contain");
    expect(img).not.toHaveClass("object-cover");
  });
});
