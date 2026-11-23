import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state.js";
import { LAX_ILLUSTRATION_NAMES, LaxIllustration } from "./lax-illustration.js";
import { MediaPlaceholder } from "./media-placeholder.js";

describe("LaxIllustration", () => {
  it.each(LAX_ILLUSTRATION_NAMES)(
    "draws %s as a decorative, single-weight line drawing",
    (name) => {
      const { container } = render(<LaxIllustration name={name} />);
      const svg = container.querySelector("svg");
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("stroke-width", "1.5");
      expect(svg).toHaveAttribute("fill", "none");
      for (const path of container.querySelectorAll("path")) {
        expect(path).toHaveAttribute("vector-effect", "non-scaling-stroke");
      }
    },
  );

  it("only animates when the person has not asked for reduced motion", () => {
    const { container } = render(<LaxIllustration name="frame" />);
    expect(container.querySelector("style")?.textContent).toContain(
      "prefers-reduced-motion:no-preference",
    );
  });
});

describe("EmptyState", () => {
  it("draws a named illustration above the title and sentence", () => {
    const { container } = render(
      <EmptyState
        illustration="parcel"
        size="compact"
        title="No orders yet"
        description="Orders appear here."
      />,
    );
    expect(container.querySelector('svg[data-illustration="parcel"]')).not.toBeNull();
    expect(screen.getByRole("heading", { name: "No orders yet" })).toBeInTheDocument();
  });
});

describe("MediaPlaceholder", () => {
  it("shows the hatched placeholder with its label", () => {
    render(<MediaPlaceholder label="Lot artwork" title="The Blue Hour, 2021" />);
    const mat = screen.getByRole("img", { name: "Lot artwork placeholder" });
    expect(mat).toHaveTextContent("Lot artwork");
    expect(mat.querySelector("pattern")).not.toBeNull();
  });

  it("sets the label in the family's label face (Outfit), never monospace", () => {
    render(<MediaPlaceholder label="Lot artwork" />);
    const label = screen.getByText("Lot artwork");
    expect(label).toHaveClass("font-label", "text-xs");
    expect(label).not.toHaveClass("font-mono");
  });

  it("falls back to the work's title for assistive tech", () => {
    render(<MediaPlaceholder title="The Blue Hour" />);
    expect(screen.getByRole("img", { name: "The Blue Hour placeholder" })).toBeInTheDocument();
  });

  it("draws the dark tone dark whatever the page theme", () => {
    render(<MediaPlaceholder label="Lot artwork" tone="dark" />);
    const mat = screen.getByRole("img", { name: "Lot artwork placeholder" });
    // The fixed dark scope resolves the lax `light-dark()` tokens to their dark side.
    expect(mat).toHaveAttribute("data-lax-scheme", "dark");
    expect(mat).toHaveClass("bg-(--lax-sunken)");
    expect(mat.querySelector("svg")).toHaveClass("text-(--lax-line)");
    expect(screen.getByText("Lot artwork")).toHaveClass("text-(--lax-muted)");
  });

  it.each(["light", "auto"] as const)("leaves the %s tone on the page theme", (tone) => {
    render(<MediaPlaceholder label="Lot artwork" tone={tone} />);
    const mat = screen.getByRole("img", { name: "Lot artwork placeholder" });
    expect(mat).not.toHaveAttribute("data-lax-scheme");
    expect(mat).toHaveClass("bg-surface-container");
    expect(screen.getByText("Lot artwork")).toHaveClass("text-on-surface-variant");
  });
});
