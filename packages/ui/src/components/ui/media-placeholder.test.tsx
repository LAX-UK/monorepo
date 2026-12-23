import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER_LABELS, PLACEHOLDER_LABEL_MIN_WIDTH_PX } from "./media-placeholder-labels.js";
import { MediaPlaceholder } from "./media-placeholder.js";

describe("MediaPlaceholder label threshold", () => {
  it("reads its label to assistive tech whatever the frame width", () => {
    render(<MediaPlaceholder label={PLACEHOLDER_LABELS.lot} />);
    expect(screen.getByRole("img", { name: "Lot artwork placeholder" })).toBeTruthy();
  });

  it("shows the label only from the shared minimum width, by container query", () => {
    render(<MediaPlaceholder label={PLACEHOLDER_LABELS.lot} />);
    const label = screen.getByText("Lot artwork");
    expect(PLACEHOLDER_LABEL_MIN_WIDTH_PX).toBe(120);
    expect(label.className).toContain("hidden");
    expect(label.className).toContain(`@min-[${PLACEHOLDER_LABEL_MIN_WIDTH_PX}px]:flex`);
    expect(screen.getByRole("img").className).toContain("[container-type:inline-size]");
  });

  it("can be read exactly as given, for a state staff need to hear", () => {
    render(<MediaPlaceholder title="Thames" accessibleName="No picture yet" />);
    expect(screen.getByRole("img", { name: "No picture yet" })).toBeTruthy();
  });

  it("can be decorative, with the same look", () => {
    const { container } = render(<MediaPlaceholder title="Thames" decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("draws the hatch alone without a label", () => {
    const { container } = render(<MediaPlaceholder title="Thames" />);
    expect(container.querySelector("span")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("uses initials for an artist, in place of a label", () => {
    render(<MediaPlaceholder shape="circle" monogram="AB" label="ignored" />);
    expect(screen.getByText("AB")).toBeTruthy();
    expect(screen.queryByText("ignored")).toBeNull();
  });
});

describe("PLACEHOLDER_LABELS", () => {
  it("is one list of short, sentence-case labels", () => {
    for (const label of Object.values(PLACEHOLDER_LABELS)) {
      expect(label.length).toBeLessThanOrEqual(18);
      expect(label).toBe(label.charAt(0).toUpperCase() + label.slice(1).toLowerCase());
    }
  });
});
