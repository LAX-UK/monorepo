import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NeedsWiderScreen } from "./needs-wider-screen.js";

describe("NeedsWiderScreen", () => {
  it("says what needs the room and the width, in one sentence", () => {
    render(
      <NeedsWiderScreen tool="Importing artworks">
        <p>Import table</p>
      </NeedsWiderScreen>,
    );
    expect(
      screen.getByText("Importing artworks needs a screen at least 1024px wide."),
    ).toBeInTheDocument();
    expect(screen.getByText("Open this page on a larger screen to use it.")).toBeInTheDocument();
  });

  it("shows the notice and the narrow view below 1024px, and the tool from 1024px", () => {
    render(
      <NeedsWiderScreen
        tool="Live clerking"
        description="Open this sale on a larger screen to run the floor. You can still follow it here."
        narrow={<p>Read-only room</p>}
      >
        <p>Clerk console</p>
      </NeedsWiderScreen>,
    );
    const narrow = screen.getByText("Read-only room").parentElement as HTMLElement;
    expect(narrow.className).toContain("lg:hidden");
    expect(narrow).toHaveTextContent("Live clerking needs a screen at least 1024px wide.");
    const wide = screen.getByText("Clerk console").parentElement as HTMLElement;
    expect(wide.className).toContain("hidden");
    expect(wide.className).toContain("lg:flex");
    expect(wide).not.toHaveTextContent("needs a screen");
  });

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <NeedsWiderScreen tool="Editing blocks" narrow={<p>Preview</p>}>
        <p>Block editor</p>
      </NeedsWiderScreen>,
    );
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // jsdom does not lay out or paint, so contrast is checked in the browser captures.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
