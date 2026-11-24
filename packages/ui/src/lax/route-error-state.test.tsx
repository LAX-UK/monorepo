import type { LaxBrandProduct } from "@auction/branding";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { ERROR_STATE_COPY, errorReferenceLine, homePageLinkLabel } from "./error-copy.js";
import { RouteErrorState } from "./route-error-state.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

function routeError(digest?: string): Error & { digest?: string } {
  return Object.assign(new Error("boom"), digest === undefined ? {} : { digest });
}

const PRODUCTS: readonly LaxBrandProduct[] = ["bid", "shop", "art", "account"];

describe("RouteErrorState", () => {
  it("says the shared title and sentence, with Try again first and the way home second", () => {
    render(<RouteErrorState error={routeError()} reset={vi.fn()} product="shop" />);
    expect(
      screen.getByRole("heading", { level: 1, name: ERROR_STATE_COPY.error.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(ERROR_STATE_COPY.error.description)).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Try again" });
    const home = screen.getByRole("link", { name: "Go to the LAX Shop home page" });
    expect(home).toHaveAttribute("href", "/");
    expect(retry.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(PRODUCTS)("names %s in the way home", (product) => {
    render(<RouteErrorState error={routeError()} reset={vi.fn()} product={product} />);
    expect(screen.getByRole("link", { name: homePageLinkLabel(product) })).toBeInTheDocument();
  });

  it("takes a product's own way home and wording", () => {
    render(
      <RouteErrorState
        error={routeError()}
        reset={vi.fn()}
        product="account"
        homeHref="/account"
        homeLabel="Go to my account"
        title="We couldn’t load your works"
        description="Something on our side isn’t responding."
      />,
    );
    expect(screen.getByRole("link", { name: "Go to my account" })).toHaveAttribute(
      "href",
      "/account",
    );
    expect(
      screen.getByRole("heading", { name: "We couldn’t load your works" }),
    ).toBeInTheDocument();
  });

  it("re-renders the segment on Try again", () => {
    const reset = vi.fn();
    render(<RouteErrorState error={routeError()} reset={reset} product="bid" />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("shows the digest as a reference line, and nothing when there is none", () => {
    const { rerender, container } = render(
      <RouteErrorState error={routeError("3141592653")} reset={vi.fn()} product="art" />,
    );
    expect(screen.getByText(errorReferenceLine("3141592653"))).toBeInTheDocument();
    expect(errorReferenceLine("3141592653")).toBe("Reference 3141592653");

    rerender(<RouteErrorState error={routeError()} reset={vi.fn()} product="art" />);
    expect(container.querySelector("[data-route-error-reference]")).toBeNull();
  });

  it("reports each error once, even with an inline callback and re-renders", () => {
    const report = vi.fn();
    const error = routeError("1");
    const { rerender } = render(
      <RouteErrorState error={error} reset={vi.fn()} product="bid" report={(e) => report(e)} />,
    );
    rerender(
      <RouteErrorState error={error} reset={vi.fn()} product="bid" report={(e) => report(e)} />,
    );
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(error);

    const next = routeError("2");
    rerender(
      <RouteErrorState error={next} reset={vi.fn()} product="bid" report={(e) => report(e)} />,
    );
    expect(report).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenLastCalledWith(next);
  });

  it("as a page, focuses its h1 and is not an assertive alert", () => {
    render(<RouteErrorState error={routeError()} reset={vi.fn()} product="bid" />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("as a section, announces politely after mount and leaves focus where it was", async () => {
    render(
      <main>
        <h1>Your works</h1>
        <RouteErrorState error={routeError()} reset={vi.fn()} product="account" headingLevel="h2" />
      </main>,
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    // Mounted empty, so the region is in the tree before its text arrives.
    expect(region).toHaveTextContent(/^$/);
    await waitFor(() =>
      expect(region).toHaveTextContent(
        `${ERROR_STATE_COPY.error.title}. ${ERROR_STATE_COPY.error.description}`,
      ),
    );
    // The buttons are not part of the announcement.
    expect(region).not.toContainElement(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveFocus();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("as a section, announces a new error again", async () => {
    const { rerender } = render(
      <RouteErrorState error={routeError()} reset={vi.fn()} product="shop" headingLevel="h3" />,
    );
    const region = screen.getByRole("status");
    await waitFor(() => expect(region).toHaveTextContent(ERROR_STATE_COPY.error.title));
    rerender(
      <RouteErrorState error={routeError()} reset={vi.fn()} product="shop" headingLevel="h3" />,
    );
    expect(region).toHaveTextContent(/^$/);
    await waitFor(() => expect(region).toHaveTextContent(ERROR_STATE_COPY.error.title));
  });

  it("reads a numeric digest as the reference, as the Sentry tag does", () => {
    const error = Object.assign(new Error("boom"), { digest: 2718281828 as unknown as string });
    render(<RouteErrorState error={error} reset={vi.fn()} product="bid" />);
    expect(screen.getByText(errorReferenceLine("2718281828"))).toBeInTheDocument();
  });

  it("leaves out a blank digest", () => {
    const { container } = render(
      <RouteErrorState error={routeError("  ")} reset={vi.fn()} product="bid" />,
    );
    expect(container.querySelector("[data-route-error-reference]")).toBeNull();
  });

  it("draws the product's own buttons when given a renderer, with the kit's wording", () => {
    const reset = vi.fn();
    render(
      <RouteErrorState
        error={routeError()}
        reset={reset}
        product="art"
        renderAction={(action) =>
          action.kind === "retry" ? (
            <button type="button" data-product-action={action.priority} onClick={action.onClick}>
              {action.label}
            </button>
          ) : (
            <a data-product-action={action.priority} href={action.href}>
              {action.label}
            </a>
          )
        }
      />,
    );
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toHaveAttribute("data-product-action", "primary");
    fireEvent.click(retry);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Go to the lax.art home page" })).toHaveAttribute(
      "data-product-action",
      "secondary",
    );
  });

  it("uses the app's link component for the way home", () => {
    const Link = ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
      <a href={href} data-app-link {...rest}>
        {children}
      </a>
    );
    render(<RouteErrorState error={routeError()} reset={vi.fn()} product="bid" Link={Link} />);
    expect(screen.getByRole("link", { name: "Go to the LAX Bid home page" })).toHaveAttribute(
      "data-app-link",
    );
  });

  it("has no axe violations as a page or a section", async () => {
    const page = render(
      <main>
        <RouteErrorState error={routeError("42")} reset={vi.fn()} product="shop" />
      </main>,
    );
    expect(await axeViolations(page.container)).toEqual([]);
    page.unmount();

    const section = render(
      <main>
        <h1>Portfolio</h1>
        <RouteErrorState
          error={routeError("42")}
          reset={vi.fn()}
          product="account"
          headingLevel="h2"
        />
      </main>,
    );
    expect(await axeViolations(section.container)).toEqual([]);
  });
});
