import { SaleroomCatalogToolbarRow } from "@/components/sections/saleroom/saleroom-catalog-toolbar-row";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/foo/123",
  useSearchParams: () => searchParams,
}));

const baseProps = {
  basePath: "/sales/foo/123",
  layoutView: "grid" as const,
  countLabel: "24 lots",
  resultCountLabel: "Show 24 lots",
  controls: { toolbar: true, search: true },
  statusCounts: null,
  withdrawnLotCount: 0,
};

describe("SaleroomCatalogToolbarRow", () => {
  it("renders mobile filter trigger and view switcher on one row", async () => {
    searchParams = new URLSearchParams();

    render(<SaleroomCatalogToolbarRow {...baseProps} />);

    expect((await screen.findAllByRole("button", { name: /Filters/i })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("group", { name: "View" }).length).toBe(1);
    expect(screen.queryByTestId("mobile-trailing-row")).not.toBeInTheDocument();

    const allLink = screen.getByRole("link", { name: "All" });
    expect(allLink.closest(".hidden.lg\\:flex")).toBeTruthy();
  });

  it("shows filter badge and active status chip when status is set", async () => {
    searchParams = new URLSearchParams("status=live");

    render(<SaleroomCatalogToolbarRow {...baseProps} />);

    expect(
      (await screen.findAllByRole("button", { name: /Filters.*1 active filters/i })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByLabelText("Active filters")).toBeInTheDocument();
    const activeFilters = screen.getByLabelText("Active filters");
    expect(activeFilters).toHaveTextContent("Live");
    expect(activeFilters.querySelector('a[href="/sales/foo/123"]')).toBeTruthy();
  });

  it("does not render active filters when status is all", () => {
    searchParams = new URLSearchParams();

    render(<SaleroomCatalogToolbarRow {...baseProps} />);

    expect(screen.queryByLabelText("Active filters")).not.toBeInTheDocument();
  });

  it("shows the lots alone, with no toolbar, for a small sale", () => {
    searchParams = new URLSearchParams();

    render(
      <SaleroomCatalogToolbarRow {...baseProps} controls={{ toolbar: false, search: false }} />,
    );

    expect(screen.getByRole("heading", { name: "Lots" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "All" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "View" })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("keeps a way to clear a filter left in the address of a small sale", () => {
    searchParams = new URLSearchParams("status=live");

    render(
      <SaleroomCatalogToolbarRow {...baseProps} controls={{ toolbar: false, search: false }} />,
    );

    expect(screen.getByLabelText("Active filters")).toBeInTheDocument();
  });

  it("shows the sort choice as text first and as the sort menu once its part has loaded", async () => {
    searchParams = new URLSearchParams("sort=priceDesc");

    render(<SaleroomCatalogToolbarRow {...baseProps} />);

    const standIn = screen.getByRole("button", { name: "Sort: Price: high to low" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sort: Price: high to low" })).toHaveAttribute(
        "aria-haspopup",
        "menu",
      ),
    );
    expect(standIn.className).toBe(
      screen.getByRole("button", { name: "Sort: Price: high to low" }).className,
    );
  });

  it("keeps the lots count label while the statuses are not counted", () => {
    searchParams = new URLSearchParams();

    render(<SaleroomCatalogToolbarRow {...baseProps} />);

    expect(screen.getByText("24 lots")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All" })).toBeInTheDocument();
  });

  it("puts the counts in the status segments instead of a separate lots count", () => {
    searchParams = new URLSearchParams();

    render(
      <SaleroomCatalogToolbarRow
        {...baseProps}
        statusCounts={{ all: 24, live: 4, upcoming: 12, ended: 8, withdrawn: 0 }}
      />,
    );

    expect(screen.queryByText("24 lots")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All 24 lots" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Live 4 lots" })).toBeInTheDocument();
  });

  it("offers search only from the search threshold", () => {
    searchParams = new URLSearchParams();

    const { rerender } = render(
      <SaleroomCatalogToolbarRow {...baseProps} controls={{ toolbar: true, search: false }} />,
    );
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();

    rerender(
      <SaleroomCatalogToolbarRow {...baseProps} controls={{ toolbar: true, search: true }} />,
    );
    expect(screen.getAllByRole("searchbox").length).toBeGreaterThan(0);
  });

  it("offsets sticky toolbar below anchor tabs", () => {
    searchParams = new URLSearchParams();
    const { container } = render(<SaleroomCatalogToolbarRow {...baseProps} />);
    const sticky = container.querySelector(".sticky");
    expect(sticky?.className).toContain("calc(var(--header-offset");
  });
});
