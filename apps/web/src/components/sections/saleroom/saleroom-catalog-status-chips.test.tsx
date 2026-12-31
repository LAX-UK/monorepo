import { SaleroomCatalogStatusChips } from "@/components/sections/saleroom/saleroom-catalog-status-chips";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));

describe("SaleroomCatalogStatusChips", () => {
  it("renders strip layout with all status links", () => {
    searchParams = new URLSearchParams();

    render(<SaleroomCatalogStatusChips basePath="/sales/foo/123" layout="strip" />);

    expect(screen.getByLabelText("Lot status")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("href", "/sales/foo/123");
    expect(screen.getByRole("link", { name: "Live" })).toHaveAttribute(
      "href",
      "/sales/foo/123?status=live",
    );
  });

  it("marks the active status with aria-current only, never aria-pressed", () => {
    searchParams = new URLSearchParams("status=live");

    render(<SaleroomCatalogStatusChips basePath="/sales/foo/123" layout="strip" />);

    const live = screen.getByRole("link", { name: "Live" });
    expect(live).toHaveAttribute("aria-current", "page");
    expect(live).not.toHaveAttribute("aria-pressed");
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("marks active status in list layout", () => {
    searchParams = new URLSearchParams("status=upcoming&view=list");

    render(<SaleroomCatalogStatusChips basePath="/sales/foo/123" layout="list" />);

    expect(screen.getByLabelText("Lot status")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upcoming" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Upcoming" })).toHaveAttribute(
      "href",
      "/sales/foo/123?status=upcoming&view=list",
    );
  });

  it("draws the strip as the kit segmented links, with the selected segment lifted", () => {
    searchParams = new URLSearchParams("status=live");

    render(<SaleroomCatalogStatusChips basePath="/sales/foo/123" layout="strip" />);

    const live = screen.getByRole("link", { name: "Live" });
    expect(live).toHaveClass("rounded-lax-badge", "aria-[current=page]:bg-lax-raised");
    expect(live.parentElement).toHaveClass("h-lax-control-md", "rounded-lax-control");
    expect(live.querySelector('[aria-hidden="true"]')).toHaveClass("bg-[var(--lax-live-dot)]");
    expect(screen.getByRole("link", { name: "Upcoming" }).querySelector("span")).toBeNull();
  });

  it("shows each status's lots inside its segment, All with the withdrawn lots too", () => {
    searchParams = new URLSearchParams();

    render(
      <SaleroomCatalogStatusChips
        basePath="/sales/foo/123"
        layout="strip"
        counts={{ all: 19, live: 2, upcoming: 10, ended: 5, withdrawn: 2 }}
      />,
    );

    expect(screen.getByRole("link", { name: "All 19 lots" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Live 2 lots" })).toHaveAttribute(
      "href",
      "/sales/foo/123?status=live",
    );
    expect(screen.getByRole("link", { name: "Upcoming 10 lots" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ended 5 lots" })).toBeInTheDocument();
  });

  it("keeps the vertical list free of counts and of the segmented look", () => {
    searchParams = new URLSearchParams();

    render(
      <SaleroomCatalogStatusChips
        basePath="/sales/foo/123"
        layout="list"
        counts={{ all: 19, live: 2, upcoming: 10, ended: 5, withdrawn: 2 }}
      />,
    );

    expect(screen.getByRole("link", { name: "Live" })).toHaveClass("w-full");
  });

  it("offers Withdrawn with its count only when the sale has withdrawn lots", () => {
    searchParams = new URLSearchParams();
    const counts = { all: 24, live: 0, upcoming: 0, ended: 21, withdrawn: 3 };

    const { rerender } = render(
      <SaleroomCatalogStatusChips
        basePath="/sales/foo/123"
        counts={counts}
        withdrawnLotCount={3}
      />,
    );
    expect(screen.getByRole("link", { name: "Withdrawn 3 lots" })).toHaveAttribute(
      "href",
      "/sales/foo/123?status=withdrawn",
    );

    rerender(<SaleroomCatalogStatusChips basePath="/sales/foo/123" withdrawnLotCount={0} />);
    expect(screen.queryByRole("link", { name: /Withdrawn/ })).toBeNull();
  });
});
