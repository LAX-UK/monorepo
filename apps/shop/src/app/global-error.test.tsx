// @vitest-environment jsdom
import { LAX_THEME_COOKIE } from "@auction/marketing-ui/theme/lax-theme";
import { GLOBAL_ERROR_PAGE_COLORS } from "@auction/ui/lax";
import * as Sentry from "@sentry/nextjs";
import { cleanup, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-m" },
  outfit: { variable: "font-o" },
}));

const { default: ShopGlobalError } = await import("./global-error");

/**
 * The page is a whole document (`<html>`), so it renders into a document of its own, in a frame,
 * never into the shared test document: later test files in the same process (CI runs them in one
 * fork) keep a clean `document`. `cleanup()` unmounts it and the frame is removed after each test.
 */
const frames: HTMLIFrameElement[] = [];
function loadPage(error = Object.assign(new Error("boom"), { digest: "abc" })) {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  frames.push(frame);
  const page = frame.contentDocument as Document;
  const view = render(<ShopGlobalError error={error} reset={vi.fn()} />, {
    container: page as unknown as HTMLElement,
    baseElement: page.documentElement,
  });
  return { page, body: within(page.body), view };
}

function removeFrames() {
  cleanup();
  for (const frame of frames.splice(0)) frame.remove();
}

function setThemeCookie(value: string | null) {
  document.cookie =
    value === null
      ? `${LAX_THEME_COOKIE}=; path=/; max-age=0`
      : `${LAX_THEME_COOKIE}=${value}; path=/`;
}

/** axe checks nodes of its own window, so it runs inside the page's frame. */
async function axeViolations(page: Document) {
  const { source } = (await import("axe-core")).default;
  const script = page.createElement("script");
  script.textContent = source;
  page.head.appendChild(script);
  const axe = (page.defaultView as unknown as { axe: typeof import("axe-core") }).axe;
  script.remove();
  const results = await axe.run(page.documentElement, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return {
    violations: results.violations.map((v) => `${v.id}: ${v.help}`),
    passed: results.passes.map((p) => p.id),
  };
}

describe("lax shop global error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setThemeCookie(null);
  });
  afterEach(() => {
    removeFrames();
    setThemeCookie(null);
  });

  it("is the shared crash page for lax shop, in British English with the app's fonts", () => {
    const { page, body } = loadPage();
    expect(page.documentElement.getAttribute("lang")).toBe("en-GB");
    expect(page.documentElement.className).toContain("font-m font-o");
    expect(page.body.hasAttribute("data-lax-global-error")).toBe(true);
    expect(body.getByRole("heading", { level: 1 }).textContent).toBe("Something went wrong");
    expect(page.body.textContent).toContain("We couldn’t load lax shop.");
  });

  it("keeps a plain main landmark, a retry and a way home", () => {
    const { body } = loadPage();
    const main = body.getByRole("main");
    expect(main.getAttribute("role")).toBeNull();
    expect(within(main).getByRole("button", { name: "Try again" })).toBeTruthy();
    const home = within(main).getByRole("link", { name: "Go to the lax shop home page" });
    expect(home.getAttribute("href")).toBe("/");
  });

  it("reports the error to Sentry exactly once", () => {
    const error = Object.assign(new Error("boom"), { digest: "abc" });
    loadPage(error);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });

  it("follows the device's setting when the visitor saved no theme", () => {
    const { page } = loadPage();
    const css = page.querySelector("style")?.textContent ?? "";
    expect(css).toContain("@media (prefers-color-scheme:dark)");
  });

  it.each(["dark", "light"] as const)("follows the visitor's saved %s LAX theme", (saved) => {
    setThemeCookie(saved);
    const { page } = loadPage();
    const css = page.querySelector("style")?.textContent ?? "";
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).toContain(`--ge-page:${GLOBAL_ERROR_PAGE_COLORS[saved].page}`);
    expect(page.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe(saved);
  });

  it("has no axe violations", async () => {
    const { page } = loadPage();
    const { violations, passed } = await axeViolations(page);
    expect(violations).toEqual([]);
    // It checked the page itself, not an empty frame.
    expect(passed).toEqual(
      expect.arrayContaining(["html-lang-valid", "document-title", "button-name", "link-name"]),
    );
  });

  it("leaves the shared test document as it found it", () => {
    loadPage();
    removeFrames();
    expect(document.body.childElementCount).toBe(0);
    expect(document.documentElement.getAttribute("lang")).not.toBe("en-GB");
    expect(document.body.hasAttribute("data-lax-global-error")).toBe(false);
    expect(document.querySelector("main")).toBeNull();
  });
});
