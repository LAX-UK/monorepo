import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MediaLoadingPicture } from "./media-loading-picture";

describe("MediaLoadingPicture", () => {
  it("shows the loading placeholder, named for assistive tech, with no image request", () => {
    const { container } = render(<MediaLoadingPicture title="Ines Calder" />);
    expect(screen.getByRole("img", { name: "Ines Calder placeholder" })).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });
});
