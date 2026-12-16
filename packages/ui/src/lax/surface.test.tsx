import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Surface } from "./surface.js";

describe("Surface", () => {
  it("draws the card on lax tokens", () => {
    render(<Surface data-testid="s">Body</Surface>);
    const el = screen.getByTestId("s");
    expect(el.tagName).toBe("DIV");
    for (const c of ["bg-lax-surface", "border-lax-line", "text-lax-fg"]) {
      expect(el.className).toContain(c);
    }
    expect(el).toHaveTextContent("Body");
  });

  it("renders the element named by `as` and passes attributes through", () => {
    render(
      <Surface as="section" aria-label="Summary" padding="md" className="mt-4">
        x
      </Surface>,
    );
    const el = screen.getByRole("region", { name: "Summary" });
    expect(el.tagName).toBe("SECTION");
    expect(el.className).toContain("p-4");
    expect(el.className).toContain("mt-4");
  });

  it("can be a list item", () => {
    render(
      <ul>
        <Surface as="li">One</Surface>
      </ul>,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("One");
  });

  it("reproduces the old card: 2xl radius, hairline, surface fill, Tailwind's shadow-md", () => {
    render(<Surface data-testid="s" />);
    const cls = screen.getByTestId("s").className.split(" ");
    expect(cls).toContain("rounded-2xl");
    expect(cls).toContain("shadow-md");
    expect(cls).not.toContain("rounded-lax-card");
    expect(cls).not.toContain("shadow-lax-md");
  });

  it("reproduces the section: 12px frame, 40% surface fill, no shadow, its own padding", () => {
    render(<Surface variant="section" data-testid="s" />);
    const cls = screen.getByTestId("s").className.split(" ");
    for (const c of [
      "rounded-xl",
      "border",
      "border-lax-line",
      "bg-lax-surface/40",
      "p-4",
      "sm:p-6",
    ]) {
      expect(cls).toContain(c);
    }
    expect(cls.some((c) => c.startsWith("shadow"))).toBe(false);
  });

  it("reproduces the inset: sunken fill, framed, clipped", () => {
    render(<Surface variant="inset" data-testid="s" />);
    const cls = screen.getByTestId("s").className.split(" ");
    for (const c of ["rounded-xl", "border-lax-line", "bg-lax-sunken", "overflow-hidden"]) {
      expect(cls).toContain(c);
    }
    expect(cls.some((c) => c.startsWith("shadow"))).toBe(false);
  });

  it("reproduces quiet: a sunken block with no frame", () => {
    render(<Surface variant="quiet" data-testid="s" />);
    const cls = screen.getByTestId("s").className.split(" ");
    expect(cls).toContain("rounded-lg");
    expect(cls).toContain("bg-lax-sunken");
    expect(cls).not.toContain("border");
  });

  it("scales padding sm, md and lg", () => {
    const { rerender } = render(<Surface padding="sm" data-testid="s" />);
    expect(screen.getByTestId("s").className).toContain("p-3");
    rerender(<Surface padding="md" data-testid="s" />);
    expect(screen.getByTestId("s").className).toContain("p-4 sm:p-5");
    rerender(<Surface padding="lg" data-testid="s" />);
    expect(screen.getByTestId("s").className).toContain("p-5 sm:p-6");
    rerender(<Surface data-testid="s" />);
    expect(screen.getByTestId("s").className).not.toMatch(/(^| )p-\d/);
  });

  it("interactive adds the hover fill and the focus-within ring", () => {
    const { rerender } = render(<Surface interactive data-testid="s" />);
    const cls = screen.getByTestId("s").className;
    for (const c of [
      "transition-colors",
      "hover:bg-lax-neutral-bg/50",
      "focus-within:ring-2",
      "focus-within:ring-offset-2",
    ]) {
      expect(cls).toContain(c);
    }
    rerender(<Surface data-testid="s" />);
    expect(screen.getByTestId("s").className).not.toContain("hover:");
  });
});
