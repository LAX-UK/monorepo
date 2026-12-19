import { MarketingPagination } from "@/components/marketing/marketing-pagination";
import { buildMarketingPageWindow } from "@/lib/marketing/pagination";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const href = (page: number) => `/sales?page=${page}`;

function rail(currentPage: number, totalPages: number) {
  const window = buildMarketingPageWindow({ currentPage, totalPages, getPageHref: href });
  return (
    <MarketingPagination
      aria-label="Sales calendar pagination"
      prev={{ href: currentPage > 1 ? href(currentPage - 1) : null }}
      next={{ href: currentPage < totalPages ? href(currentPage + 1) : null }}
      pages={window.pages}
      showEllipsis={window.showEllipsis}
      getPageHref={href}
      {...(window.trailingPage ? { trailingPage: window.trailingPage } : {})}
    />
  );
}

describe("MarketingPagination", () => {
  it("is a named navigation landmark with the current page marked and numbers written 01", () => {
    render(rail(5, 12));
    const nav = screen.getByRole("navigation", { name: "Sales calendar pagination" });
    const current = within(nav).getByRole("link", { current: "page" });
    expect(current).toHaveTextContent("05");
    expect(current).toHaveAttribute("href", href(5));
  });

  it("links the previous and next pages, the neighbours, the first and the last", () => {
    render(rail(5, 12));
    const nav = screen.getByRole("navigation");
    const targets = within(nav)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(targets).toEqual([4, 1, 4, 5, 6, 12, 6].map(href));
    expect(within(nav).getByRole("link", { name: "Previous" })).toHaveAttribute("href", href(4));
    expect(within(nav).getByRole("link", { name: "Next" })).toHaveAttribute("href", href(6));
  });

  it("shows no way back on the first page: previous is a disabled button, not a link", () => {
    render(rail(1, 3));
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Previous" })).toBeNull();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", href(2));
  });

  it("shows no way on from the last page", () => {
    render(rail(3, 3));
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", href(2));
  });

  it("draws previous and next only when it has no page links", () => {
    render(
      <MarketingPagination
        aria-label="Search results pagination"
        prev={{ href: null }}
        next={{ href: "/search?page=2" }}
        pages={[]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Search results pagination" });
    expect(within(nav).getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(within(nav).getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/search?page=2",
    );
    expect(within(nav).getAllByRole("listitem")).toHaveLength(2);
  });

  it("renders links through the router's link when one is given", () => {
    render(
      <MarketingPagination
        prev={{ href: null }}
        next={{ href: href(2) }}
        pages={[
          { page: 1, href: href(1), current: true },
          { page: 2, href: href(2) },
        ]}
        renderLink={({ href: to, className, children, "aria-current": current }) => (
          <a data-router href={to} className={className} aria-current={current}>
            {children}
          </a>
        )}
      />,
    );
    for (const link of screen.getAllByRole("link")) expect(link).toHaveAttribute("data-router");
  });
});
