/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PressDayMediaRail } from "./press-day-media-rail";

const item = {
  id: "s1",
  title: "Autumn sale",
  href: "/s",
  galleryHref: "/s/gallery",
  coverImageUrl: null as string | null,
  dayImageCount: 3,
  endDateLabel: null,
};

describe("PressDayMediaRail cover", () => {
  it("shows the hatch, keeping the count in the card text, when there is no cover", () => {
    const { container } = render(<PressDayMediaRail items={[item]} variant="grid" />);
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(screen.getByText(/3 auction day items/)).toBeInTheDocument();
  });

  it("shows the same hatch when the cover fails", () => {
    const { container } = render(
      <PressDayMediaRail items={[{ ...item, coverImageUrl: "/gone.jpg" }]} variant="grid" />,
    );
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });
});
