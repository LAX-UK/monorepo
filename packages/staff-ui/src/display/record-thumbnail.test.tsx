import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecordThumbnail } from "./record-thumbnail.js";

describe("RecordThumbnail", () => {
  it("shows the picture when there is one", () => {
    const { container } = render(<RecordThumbnail src="/a.jpg" title="Thames at low tide" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/a.jpg");
  });

  it("uses the hatched placeholder without a picture", () => {
    const { container } = render(<RecordThumbnail src={null} title="Thames at low tide" />);
    // The title beside it names the record, so the hatch is decorative.
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("falls back to the placeholder when the picture cannot load", () => {
    const { container } = render(<RecordThumbnail src="/gone.jpg" title="Thames" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
