// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArtworkUnlistedState } from "@/components/artwork/artwork-unlisted-state";
import { DETAIL_NOT_FOUND_COPY } from "@/content/catalogue-not-found-copy";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DetailNotFound } from "./detail-not-found";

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
      // The accessible name leaves out the aria-hidden eyebrow: this is what a screen reader hears.
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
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

  it("marks the back link and the next step as touch targets", () => {
    render(<DetailNotFound kind="artist" />);
    expect(screen.getByRole("link", { name: "← Back to LAX Shop" }).className).toContain(
      "shop-detail__back",
    );
    expect(screen.getByRole("link", { name: "Browse artists" }).className).toContain(
      "shop-detail__action",
    );
    // One focus ring per component: both links use Shop's own ring.
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("shop-focus-ring");
    }
    cleanup();
    render(<ArtworkUnlistedState editions={[]} />);
    expect(document.querySelector("main a.shop-detail__action")).not.toBeNull();
  });

  it("gives those links a 44px tap area on a touch screen", () => {
    const css = readFileSync(join(process.cwd(), "src/app/catalogue.css"), "utf8");
    const coarse = css.match(
      /@media \(pointer: coarse\) \{\s*\.shop-detail__back,\s*\.shop-detail__action \{([^}]*)\}/,
    );
    expect(coarse?.[1]).toMatch(/min-height: 2\.75rem;/);
    expect(coarse?.[1]).toMatch(/display: inline-flex;/);
  });

  it("has no axe violations", async () => {
    const { container } = render(<DetailNotFound kind="category" />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
