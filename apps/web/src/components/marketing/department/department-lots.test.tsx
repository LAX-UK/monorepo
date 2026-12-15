import { parseDepartmentListing } from "@/lib/departments/department-listing";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentLots, type DepartmentViewer } from "./department-lots";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/analytics/view-item-list-tracker", () => ({
  ViewItemListTracker: () => null,
}));
vi.mock("@/components/marketing/catalog-lot-view-client", () => ({
  CatalogLotViewClient: ({ lots }: { lots: unknown[] }) => (
    <div data-testid="lots">{lots.length}</div>
  ),
}));
vi.mock("@/components/marketing/search-pagination-bar", () => ({
  SearchPaginationBar: ({ nextHref }: { nextHref: string }) => <a href={nextHref}>Next page</a>,
}));
vi.mock("@/lib/lot/to-catalog-lot-vm", () => ({ toCatalogLotVMs: (lots: unknown[]) => lots }));

afterEach(cleanup);

const viewer: DepartmentViewer = {
  currentUserId: null,
  isAuthenticated: false,
  canParticipate: false,
  watchedLotIds: [],
};

function renderLots(over: Partial<React.ComponentProps<typeof DepartmentLots>> = {}) {
  return render(
    <DepartmentLots
      path="/departments/paintings"
      department="Paintings"
      noun="paintings"
      categoryId="c1"
      listing={parseDepartmentListing({})}
      lots={[]}
      hasNext={false}
      total={0}
      loadFailed={false}
      treatments={{}}
      viewer={viewer}
      {...over}
    />,
  );
}

describe("DepartmentLots", () => {
  it("lists the lots with a link to the next page", () => {
    renderLots({ lots: [{ id: "a" }, { id: "b" }] as never, hasNext: true, total: 30 });
    expect(screen.getByTestId("lots").textContent).toBe("2");
    expect(screen.getByText("Next page").getAttribute("href")).toBe(
      "/departments/paintings?offset=24",
    );
  });

  it("points an empty department at upcoming auctions", () => {
    renderLots();
    expect(screen.getByText("Nothing is on sale in paintings right now")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "See upcoming auctions" }).getAttribute("href"),
    ).toContain("upcoming");
  });

  it("says no lots match when a filter is on, and offers to clear it", () => {
    renderLots({ listing: parseDepartmentListing({ ending: "24h" }) });
    expect(screen.getByText("No lots match these filters")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe(
      "/departments/paintings",
    );
  });

  it("says so when the lots could not be read, rather than showing an empty department", () => {
    renderLots({ loadFailed: true });
    expect(screen.getByText("Could not load lots")).toBeTruthy();
    expect(screen.queryByText(/Nothing is on sale/)).toBeNull();
  });
});
