import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { BID_MARK, LAX_PRODUCT_NAMES, type LaxBrandProduct, laxLockup } from "@auction/branding";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { ERROR_STATE_COPY, TRY_AGAIN_IN_A_MOMENT } from "./error-copy.js";
import { GLOBAL_ERROR_PAGE_COLORS } from "./global-error-page-colors.js";
import { GlobalErrorPage } from "./global-error-page.js";

const PRODUCTS: readonly LaxBrandProduct[] = ["bid", "shop", "art", "account"];

/** The page is a whole document, so it renders into the document, as Next renders it. */
function renderPage(ui: React.ReactElement) {
  return render(ui, { container: document as unknown as HTMLElement });
}

describe("GlobalErrorPage", () => {
  it("draws its own British English document, since it replaces the root layout", () => {
    renderPage(<GlobalErrorPage product="bid" reset={vi.fn()} />);
    expect(document.documentElement).toHaveAttribute("lang", "en-GB");
    expect(document.body).toHaveAttribute("data-lax-global-error");
    expect(document.title).toBe("Something went wrong · lax bid");
  });

  it("keeps a plain main landmark with the live region inside it", () => {
    renderPage(<GlobalErrorPage product="art" reset={vi.fn()} />);
    const main = screen.getByRole("main");
    expect(main).not.toHaveAttribute("role");
    expect(main).toHaveAttribute("id", "main-content");
    const alert = within(main).getByRole("alert");
    expect(
      within(alert).getByRole("heading", { level: 1, name: ERROR_STATE_COPY.error.title }),
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent(`We couldn’t load lax art. ${TRY_AGAIN_IN_A_MOMENT}`);
    // The actions are not part of the announcement.
    expect(within(alert).queryByRole("button")).toBeNull();
  });

  it("Try again calls reset", () => {
    const reset = vi.fn();
    renderPage(<GlobalErrorPage product="shop" reset={reset} />);
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toHaveAttribute("type", "button");
    fireEvent.click(retry);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it.each(PRODUCTS)("names the way home for %s", (product) => {
    renderPage(<GlobalErrorPage product={product} reset={vi.fn()} />);
    const home = screen.getByRole("link", {
      name: `Go to the ${LAX_PRODUCT_NAMES[product]} home page`,
    });
    expect(home).toHaveAttribute("href", "/");
    expect(screen.getByRole("alert")).toHaveTextContent(
      `We couldn’t load ${LAX_PRODUCT_NAMES[product]}.`,
    );
  });

  it("takes the product's own home page and a replacement sentence", () => {
    renderPage(
      <GlobalErrorPage
        product="account"
        reset={vi.fn()}
        homeHref="/account"
        description="Root layout exploded"
      />,
    );
    expect(screen.getByRole("link", { name: "Go to the lax account home page" })).toHaveAttribute(
      "href",
      "/account",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Root layout exploded");
  });

  it("puts the app's font variable classes on <html>", () => {
    renderPage(
      <GlobalErrorPage product="bid" reset={vi.fn()} htmlClassName="font-montserrat font-outfit" />,
    );
    expect(document.documentElement).toHaveClass("font-montserrat", "font-outfit");
  });

  it("draws the mark it is given (Bid passes its own), hidden from assistive tech", () => {
    renderPage(<GlobalErrorPage product="bid" mark={BID_MARK} reset={vi.fn()} />);
    const mark = document.querySelector("svg[data-ge-mark]");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("viewBox", BID_MARK.viewBox);
    const drawn = [...(mark?.querySelectorAll("path") ?? [])].map((p) => p.getAttribute("d"));
    expect(drawn).toEqual([...BID_MARK.ink, ...BID_MARK.mist]);
  });

  it("draws the plain LAX mark by default", () => {
    renderPage(<GlobalErrorPage product="shop" reset={vi.fn()} />);
    const mark = document.querySelector("svg[data-ge-mark]");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    const mark0 = laxLockup("mark");
    expect(mark).toHaveAttribute("viewBox", mark0.viewBox);
    const drawn = [...(mark?.querySelectorAll("path") ?? [])].map((p) => p.getAttribute("d"));
    expect(drawn).toEqual([...mark0.ink, ...mark0.mist].map((p) => p.d));
  });

  it("styles itself inline, with Montserrat and Outfit, and follows the device's dark setting", () => {
    renderPage(<GlobalErrorPage product="bid" reset={vi.fn()} />);
    const css = document.querySelector("style")?.textContent ?? "";
    expect(css).toContain("@media (prefers-color-scheme:dark)");
    expect(css).toContain(`--ge-page:${GLOBAL_ERROR_PAGE_COLORS.dark.page}`);
    expect(css).toContain(":focus-visible");
    expect(screen.getByRole("heading", { level: 1 }).getAttribute("style")).toContain("Montserrat");
    expect(document.body.getAttribute("style")).toContain("Outfit");
    expect(document.querySelector("link[rel=stylesheet]")).toBeNull();
  });

  it.each(["light", "dark"] as const)(
    "follows a saved %s theme instead of the device's setting",
    (scheme) => {
      renderPage(<GlobalErrorPage product="shop" reset={vi.fn()} scheme={scheme} />);
      const css = document.querySelector("style")?.textContent ?? "";
      const other = scheme === "dark" ? "light" : "dark";
      expect(css).not.toContain("prefers-color-scheme");
      expect(css).toContain(`color-scheme:${scheme};`);
      expect(css).toContain(`--ge-page:${GLOBAL_ERROR_PAGE_COLORS[scheme].page}`);
      expect(css).not.toContain(`--ge-page:${GLOBAL_ERROR_PAGE_COLORS[other].page}`);
      expect(css).toContain(":focus-visible");
      expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute(
        "content",
        scheme,
      );
    },
  );

  it("keeps the actions' background and border out of the inline styles, so hover and pressed apply", () => {
    renderPage(<GlobalErrorPage product="bid" reset={vi.fn()} />);
    const css = document.querySelector("style")?.textContent ?? "";
    for (const action of [
      screen.getByRole("button", { name: "Try again" }),
      screen.getByRole("link", { name: "Go to the lax bid home page" }),
    ]) {
      expect(action.style.background).toBe("");
      expect(action.style.backgroundColor).toBe("");
      expect(action.style.border).toBe("");
      expect(action.style.borderColor).toBe("");
    }
    expect(css).toContain(
      '[data-lax-global-error] [data-ge-action="primary"]{background:var(--ge-fg);border:1px solid transparent}',
    );
    expect(css).toContain(
      '[data-lax-global-error] [data-ge-action="secondary"]{background:transparent;border:1px solid var(--ge-edge)}',
    );
    // The base rules come before the state rules, which share their specificity.
    expect(css.indexOf('[data-ge-action="primary"]{')).toBeLessThan(
      css.indexOf('[data-ge-action="primary"]:hover'),
    );
    expect(css.indexOf('[data-ge-action="primary"]:hover')).toBeLessThan(
      css.indexOf('[data-ge-action="primary"]:active'),
    );
    expect(css.indexOf('[data-ge-action="secondary"]{')).toBeLessThan(
      css.indexOf('[data-ge-action="secondary"]:hover'),
    );
  });

  it("has no axe violations", async () => {
    renderPage(<GlobalErrorPage product="account" reset={vi.fn()} />);
    expect(await axeViolations(document.documentElement)).toEqual([]);
  });
});

describe("GLOBAL_ERROR_PAGE_COLORS", () => {
  it("matches the LAX system tokens in light and dark", () => {
    const require = createRequire(import.meta.url);
    const css = readFileSync(require.resolve("@auction/branding/lax-system.css"), "utf8");
    const token = (name: string) => {
      const match = css.match(
        new RegExp(`--lax-${name}:\\s*light-dark\\(([^,]+),\\s*([^)]+\\)?)\\);`),
      );
      if (!match?.[1] || !match[2]) throw new Error(`--lax-${name} not found`);
      return { light: match[1].trim(), dark: match[2].trim() };
    };
    const pairs = {
      page: token("page"),
      fg: token("fg"),
      muted: token("muted"),
      inkHover: token("ink-hover"),
      inkPressed: token("ink-pressed"),
      onInk: token("on-ink"),
      controlEdge: token("control-edge"),
      hover: token("hover"),
    };
    for (const [key, value] of Object.entries(pairs)) {
      const name = key as keyof typeof pairs;
      expect(GLOBAL_ERROR_PAGE_COLORS.light[name], `${key} light`).toBe(value.light);
      expect(GLOBAL_ERROR_PAGE_COLORS.dark[name], `${key} dark`).toBe(value.dark);
    }
  });
});
