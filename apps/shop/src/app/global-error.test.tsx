// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-m" },
  outfit: { variable: "font-o" },
}));

const { default: ShopGlobalError } = await import("./global-error");

/** The page is a whole document, so it loads as one, as the browser loads it. */
function loadPage() {
  const html = renderToStaticMarkup(
    <ShopGlobalError error={Object.assign(new Error("boom"), { digest: "abc" })} reset={vi.fn()} />,
  );
  document.open();
  document.write(`<!doctype html>${html}`);
  document.close();
}

async function axeViolations() {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(document.documentElement, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("LAX Shop global error", () => {
  it("is the shared crash page for LAX Shop, in British English with the app's fonts", () => {
    loadPage();
    expect(document.documentElement.getAttribute("lang")).toBe("en-GB");
    expect(document.documentElement.className).toContain("font-m font-o");
    expect(document.body.hasAttribute("data-lax-global-error")).toBe(true);
    expect(document.querySelector("h1")?.textContent).toBe("Something went wrong");
    expect(document.body.textContent).toContain("We couldn’t load LAX Shop.");
  });

  it("keeps a plain main landmark, a retry and a way home", () => {
    loadPage();
    const main = document.querySelector("main");
    expect(main?.getAttribute("role")).toBeNull();
    expect(main?.querySelector("button")?.textContent).toBe("Try again");
    const home = main?.querySelector("a");
    expect(home?.textContent).toBe("Go to the LAX Shop home page");
    expect(home?.getAttribute("href")).toBe("/");
  });

  it("has no axe violations", async () => {
    loadPage();
    expect(await axeViolations()).toEqual([]);
  });
});
