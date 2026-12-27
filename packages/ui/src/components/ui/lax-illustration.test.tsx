import { readFileSync } from "node:fs";
import { join } from "node:path";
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
      for (const path of container.querySelectorAll('path:not([stroke="none"])')) {
        expect(path).toHaveAttribute("vector-effect", "non-scaling-stroke");
      }
    },
  );

  it.each(["frame", "easel", "plinth", "parcel", "search", "askew"] as const)(
    "fills one face of %s with the shared hatch, under the lines",
    (name) => {
      const { container } = render(<LaxIllustration name={name} />);
      const hatched = container.querySelectorAll('path[fill^="url(#"]');
      expect(hatched).toHaveLength(1);
      const id = hatched[0]?.getAttribute("fill")?.slice(5, -1);
      expect(container.querySelector(`pattern[id="${id}"]`)).not.toBeNull();
      expect(hatched[0]).toHaveAttribute("opacity", "0.55");
      expect(hatched[0]?.nextElementSibling?.getAttribute("fill")).toBeNull();
    },
  );

  it.each(["lock", "ledger", "gavel", "ticket"] as const)("leaves %s unhatched", (name) => {
    const { container } = render(<LaxIllustration name={name} />);
    expect(container.querySelector("pattern")).toBeNull();
    expect(container.querySelector('[fill^="url(#"]')).toBeNull();
  });

  it("gives every drawing its own pattern id, so several on a page do not collide", () => {
    const { container } = render(
      <>
        <LaxIllustration name="frame" />
        <LaxIllustration name="frame" />
        <LaxIllustration name="easel" />
      </>,
    );
    const ids = [...container.querySelectorAll("pattern")].map((p) => p.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => !id.includes(":"))).toBe(true);
  });

  it("uses the shared 45 degree hatch at 7-unit spacing in the drawing's colour", () => {
    const { container } = render(<LaxIllustration name="frame" />);
    const pattern = container.querySelector("pattern");
    expect(pattern).toHaveAttribute("patternTransform", "rotate(45)");
    expect(pattern).toHaveAttribute("width", "7");
    expect(pattern?.querySelector('rect[fill="currentColor"]')).not.toBeNull();
    // The drawing strokes by default, which would outline every tile and cross-hatch the face.
    expect(pattern?.parentElement).toHaveAttribute("stroke", "none");
  });

  it("only animates when the person has not asked for reduced motion, from the kit stylesheet", () => {
    const { container } = render(<LaxIllustration name="frame" />);
    expect(container.querySelector("style")).toBeNull();
    const css = readFileSync(join(import.meta.dirname, "../../lax/illustration.css"), "utf8");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.lax-illustration/,
    );
    expect(css).toContain("var(--lax-motion-media) var(--lax-ease-decelerate)");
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

  it("keeps its hatch exactly as it was: 18-unit spacing, 1-unit line, 45 degrees", () => {
    const { container } = render(<MediaPlaceholder label="Lot artwork" />);
    const pattern = container.querySelector("pattern");
    expect(pattern?.outerHTML.replace(/id="[^"]*"/, 'id=""')).toBe(
      '<pattern id="" patternUnits="userSpaceOnUse" width="18" height="18" patternTransform="rotate(45)"><rect width="18" height="18" fill="transparent"></rect><rect width="1" height="18" fill="currentColor"></rect></pattern>',
    );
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
