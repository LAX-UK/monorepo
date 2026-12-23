// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/observability/use-report-route-error", () => ({
  useReportRouteError: () => undefined,
}));
vi.mock("./fonts", () => ({
  montserrat: { variable: "font-m" },
  outfit: { variable: "font-o" },
}));

const readLaxTheme = vi.hoisted(() => vi.fn());
vi.mock("@auction/marketing-ui/theme/lax-theme", () => ({ readLaxTheme }));

const { default: GlobalError } = await import("./global-error");

/** The page is a whole document, so it renders into a frame of its own, as shop's test does. */
function loadPage() {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const page = frame.contentDocument as Document;
  render(<GlobalError error={new Error("boom")} reset={vi.fn()} />, {
    container: page as unknown as HTMLElement,
    baseElement: page.documentElement,
  });
  return { page, frame };
}

describe("Bid global error theme", () => {
  afterEach(() => {
    cleanup();
    for (const f of document.querySelectorAll("iframe")) f.remove();
    readLaxTheme.mockReset();
  });

  it("follows the device's setting when the visitor saved no theme", () => {
    readLaxTheme.mockReturnValue(null);
    const { page } = loadPage();
    expect(page.querySelector("style")?.textContent).toContain("prefers-color-scheme");
  });

  it("follows the visitor's saved dark LAX theme", () => {
    readLaxTheme.mockReturnValue("dark");
    const { page } = loadPage();
    expect(page.querySelector("style")?.textContent).not.toContain("prefers-color-scheme");
    expect(page.querySelector('meta[name="color-scheme"]')?.getAttribute("content")).toBe("dark");
  });
});
