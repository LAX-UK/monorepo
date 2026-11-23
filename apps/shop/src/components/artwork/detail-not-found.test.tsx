// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DETAIL_NOT_FOUND_COPY, DetailNotFound } from "./detail-not-found";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("Shop detail 404s (CSW-62)", () => {
  afterEach(cleanup);

  it("goes back to LAX Shop, not the old Collect name", () => {
    render(<DetailNotFound kind="artist" />);
    const back = screen.getByRole("link", { name: "← Back to LAX Shop" });
    expect(back.getAttribute("href")).toBe("/");
    expect(document.body.textContent).not.toContain("Collect");
  });

  it.each([
    ["artist", "We can’t find that artist", "Browse artists", "/artists"],
    ["category", "We can’t find that category", "Browse categories", "/categories"],
  ] as const)(
    "says it can’t find that %s and links to the full list",
    (kind, title, label, href) => {
      render(<DetailNotFound kind={kind} />);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(`Not found${title}`);
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    },
  );

  it("follows the copy rules: curly apostrophes, no 'Please'", () => {
    for (const copy of Object.values(DETAIL_NOT_FOUND_COPY)) {
      for (const text of [copy.title, copy.description, copy.browse.label]) {
        expect(text).not.toContain("'");
        expect(text).not.toMatch(/please/i);
      }
    }
  });

  it("has no axe violations", async () => {
    const { container } = render(<DetailNotFound kind="category" />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
