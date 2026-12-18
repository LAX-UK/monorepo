import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Pagination, paginationItems } from "./index.js";

describe("paginationItems", () => {
  it("shows every page when they fit", () => {
    expect(paginationItems(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("gaps the far pages and keeps the first, last and neighbours", () => {
    expect(paginationItems(10, 20)).toEqual([1, "gap", 9, 10, 11, "gap", 20]);
  });
  it("never uses a gap for a single page", () => {
    expect(paginationItems(4, 8)).toEqual([1, 2, 3, 4, 5, "gap", 8]);
    expect(paginationItems(1, 20)).toEqual([1, 2, "gap", 20]);
  });
  it("clamps the page and handles no pages", () => {
    expect(paginationItems(99, 3)).toEqual([1, 2, 3]);
    expect(paginationItems(1, 0)).toEqual([]);
  });
});

describe("Pagination", () => {
  const hrefFor = (n: number) => `/sales?page=${n}`;

  it("renders nothing for a single page", () => {
    const { container } = render(<Pagination page={1} pageCount={1} hrefFor={hrefFor} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links each page and marks the current one", () => {
    render(<Pagination page={3} pageCount={9} hrefFor={hrefFor} label="Sales pages" />);
    expect(screen.getByRole("navigation", { name: "Sales pages" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Page 3" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Page 4" })).toHaveAttribute("href", "/sales?page=4");
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/sales?page=2");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/sales?page=4");
  });

  it("disables Previous on the first page and Next on the last, without a link", () => {
    const { rerender } = render(<Pagination page={1} pageCount={4} hrefFor={hrefFor} />);
    expect(screen.queryByRole("link", { name: "Previous" })).toBeNull();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Next" })).toBeInTheDocument();
    rerender(<Pagination page={4} pageCount={4} hrefFor={hrefFor} />);
    expect(screen.queryByRole("link", { name: "Next" })).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("writes page numbers with formatPage", () => {
    render(
      <Pagination
        page={2}
        pageCount={3}
        hrefFor={hrefFor}
        formatPage={(n) => String(n).padStart(2, "0")}
      />,
    );
    expect(screen.getByRole("link", { name: "Page 2" })).toHaveTextContent("02");
  });

  it("uses the router's link component", () => {
    const Link = vi.fn(
      ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
        <a data-router href={href} {...rest}>
          {children}
        </a>
      ),
    );
    render(<Pagination page={2} pageCount={3} hrefFor={hrefFor} linkComponent={Link} />);
    expect(document.querySelectorAll("a[data-router]").length).toBeGreaterThan(0);
  });

  it("calls onPageChange when pages are buttons", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageCount={5} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Page 3" }));
    fireEvent.click(screen.getByRole("button", { name: /Previous/ }));
    expect(onPageChange.mock.calls).toEqual([[3], [1]]);
  });

  it("never calls onPageChange for the current page", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageCount={5} onPageChange={onPageChange} />);
    expect(screen.queryByRole("button", { name: "Page 2" })).toBeNull();
    const current = document.querySelector("[aria-current=page]") as HTMLElement;
    expect(current).toHaveTextContent("Page 2");
    expect(current.tagName).not.toBe("BUTTON");
    fireEvent.click(current);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("has no axe violations", async () => {
    const { container } = render(<Pagination page={5} pageCount={20} hrefFor={hrefFor} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
