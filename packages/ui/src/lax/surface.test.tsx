import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Surface } from "./surface.js";

describe("Surface", () => {
  it("draws the card on lax tokens", () => {
    render(<Surface data-testid="s">Body</Surface>);
    const el = screen.getByTestId("s");
    expect(el.tagName).toBe("DIV");
    for (const c of ["bg-lax-surface", "border-lax-line", "rounded-lax-card", "text-lax-fg"]) {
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
});
