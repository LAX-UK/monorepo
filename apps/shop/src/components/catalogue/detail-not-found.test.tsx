// @vitest-environment jsdom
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

  it.each([
    ["artist", "We can’t find that artist", "Browse artists", "/artists"],
    ["category", "We can’t find that category", "Browse categories", "/categories"],
  ] as const)(
    "says it can’t find that %s and links to the full list",
    (kind, title, label, href) => {
      render(<DetailNotFound kind={kind} />);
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

  it("offers the full list and the editions, with no eyebrow or inline text link", () => {
    render(<DetailNotFound kind="artist" />);
    expect(screen.getByRole("link", { name: "Browse artists" }).getAttribute("href")).toBe(
      "/artists",
    );
    expect(screen.getByRole("link", { name: "Browse editions" }).getAttribute("href")).toBe(
      "/artworks",
    );
    expect(document.body.textContent).not.toContain("Not found");
    expect(document.querySelector(".shop-inline-link")).toBeNull();
  });

  it("leaves the unlisted-artwork page on its own state", () => {
    render(<ArtworkUnlistedState editions={[]} />);
    expect(document.querySelector("main a.shop-detail__action")).not.toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<DetailNotFound kind="category" />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
