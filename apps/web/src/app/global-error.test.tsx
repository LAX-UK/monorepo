import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const reportRouteError = vi.fn();
vi.mock("@/lib/observability/use-report-route-error", () => ({
  useReportRouteError: (error: unknown) => reportRouteError(error),
}));
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-m" },
  outfit: { variable: "font-o" },
}));

const { default: GlobalError } = await import("./global-error");

/** The page is a whole document, so it loads as one, as the browser loads it. */
function loadPage(
  error: Error & { digest?: string } = Object.assign(new Error("boom"), { digest: "abc" }),
) {
  const html = renderToStaticMarkup(<GlobalError error={error} reset={vi.fn()} />);
  document.open();
  document.write(`<!doctype html>${html}`);
  document.close();
  return error;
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

describe("Bid global error", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    reportRouteError.mockClear();
  });

  it("reports the error through the route-error hook", () => {
    const error = loadPage();
    expect(reportRouteError).toHaveBeenCalledWith(error);
  });

  it("is the shared crash page for LAX Bid, in British English with the app's fonts", () => {
    loadPage();
    expect(document.documentElement.getAttribute("lang")).toBe("en-GB");
    expect(document.documentElement.className).toContain("font-m font-o");
    expect(document.body.hasAttribute("data-lax-global-error")).toBe(true);
    expect(document.querySelector("h1")?.textContent).toBe("Something went wrong");
    expect(document.body.textContent).toContain("We couldn’t load LAX Bid.");
  });

  it("keeps a plain main landmark, a retry and a way home instead of 'Back to gallery'", () => {
    loadPage();
    const main = document.querySelector("main");
    expect(main?.getAttribute("id")).toBe("main-content");
    expect(main?.getAttribute("role")).toBeNull();
    expect(main?.querySelector("button")?.textContent).toBe("Try again");
    const home = main?.querySelector("a");
    expect(home?.textContent).toBe("Go to the LAX Bid home page");
    expect(home?.getAttribute("href")).toBe("/");
    expect(document.body.textContent).not.toContain("Back to gallery");
  });

  it("shows the error message in development only", () => {
    vi.stubEnv("NODE_ENV", "development");
    loadPage(new Error("Root layout exploded"));
    expect(document.body.textContent).toContain("Root layout exploded");
    vi.stubEnv("NODE_ENV", "production");
    loadPage(new Error("Root layout exploded"));
    expect(document.body.textContent).not.toContain("Root layout exploded");
  });

  it("has no axe violations", async () => {
    loadPage();
    expect(await axeViolations()).toEqual([]);
  });
});
