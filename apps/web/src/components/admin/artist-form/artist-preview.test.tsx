/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArtistPreview } from "./artist-preview";

const data = { displayName: "Ada", kindLabel: "Painter", shortBio: "", portraitUrl: "" };

describe("ArtistPreview portrait", () => {
  it("shows the hatch, not text, with no portrait", () => {
    const { container } = render(<ArtistPreview data={data} scenario="catalogue-only" />);
    expect(screen.getByRole("img", { name: "No picture yet" })).toBeInTheDocument();
    expect(screen.queryByText("No portrait")).toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("shows the same hatch when the portrait fails", () => {
    const { container } = render(
      <ArtistPreview
        data={{ ...data, portraitUrl: "https://x.test/a.jpg" }}
        scenario="catalogue-only"
      />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByRole("img", { name: "No picture yet" })).toBeInTheDocument();
    expect(container.querySelector("img[src]")).toBeNull();
  });
});
