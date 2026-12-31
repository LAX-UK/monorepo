import { SaleroomDetailView } from "@/components/sections/saleroom/saleroom-detail-view";
import type { SaleLotsPage, SaleShell } from "@/lib/data/http/sales.server";
import { SIGNED_OUT_SALE_VIEWER } from "@/lib/marketing/sale-viewer";
import { buildSaleroomPageVM } from "@/lib/marketing/saleroom-page.vm";
import type { Sale } from "@auction/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/sales/evening-sale/sale-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
  },
);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
    unobserve() {}
  },
);

const sale = {
  id: "sale-1",
  title: "Evening Sale",
  description: null,
  coverImages: [],
  categoryId: null,
  deliveryMode: "online",
  allowOnlineBidsBeforeGoLive: true,
  status: "ended",
  startTime: new Date("2026-06-01T18:00:00Z"),
  endTime: new Date("2026-06-02T18:00:00Z"),
  previewStartTime: null,
  subtitle: null,
  consignmentDeadline: null,
  timeZone: "Europe/London",
  buyerPremiumRate: "0.25",
  buyerPremiumTiers: null,
  terms: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
} as unknown as Sale;

const withdrawn = [1, 2].map((n) => ({ id: `w-${n}`, lotNumber: n, title: `Work ${n}` }));

function renderPage(publicStatus: SaleShell["publicStatus"], total: number) {
  const shell: SaleShell = {
    sale,
    publicStatus,
    withdrawnLotCount: withdrawn.length,
    resultsSummary: {
      state: "final",
      lotCount: total - withdrawn.length,
      soldCount: 0,
      currency: "GBP",
      totalWithPremium: "0.00",
      topLot: null,
      topLots: [],
      soldAtLaxAuctions: false,
      endedAt: "2026-06-02T18:00:00.000Z",
    },
  };
  const lotsPage: SaleLotsPage = {
    items: [],
    withdrawn,
    total,
    limit: 40,
    offset: 0,
    sort: "lot",
  };
  const vm = buildSaleroomPageVM({
    shell,
    lotsPage,
    filteredLots: [],
    secondary: { relatedSales: [] },
    query: {
      pageRaw: undefined,
      catalogSearch: "",
      catalogSort: "lot",
      statusFilter: null,
      isCatalogLoadAll: false,
      pageNum: 1,
      layoutViewRaw: "grid",
      urlView: "grid",
    },
    layoutView: "grid",
    viewer: SIGNED_OUT_SALE_VIEWER,
    registeredBidderCount: null,
    initialSaleroomStatus: { status: "none", currentLotId: null },
    categoryLabel: null,
    categoryLabels: [],
    now: new Date("2026-07-01T12:00:00Z"),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SaleroomDetailView
        kind="sale"
        vm={vm}
        jsonLdText="{}"
        explainerContext={undefined as never}
      />
    </QueryClientProvider>,
  );
}

describe("sale page with withdrawn lots", () => {
  it("says a sale with every lot withdrawn was cancelled, with no result figures", () => {
    renderPage("cancelled", 2);

    const notice = screen.getByRole("status", { name: "This sale was cancelled." });
    expect(within(notice).getByRole("link", { name: "View the calendar" })).toHaveAttribute(
      "href",
      "/sales",
    );
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
    expect(screen.queryByText("Ended")).toBeNull();
    expect(screen.queryByText("Sale results")).toBeNull();
    expect(screen.queryByText("Lots sold")).toBeNull();
    expect(screen.queryByText("Total lots")).toBeNull();
    expect(screen.getByText("Work 1")).toBeInTheDocument();
    expect(screen.getByText("Work 2")).toBeInTheDocument();
  });

  it("totals only the lots offered in a partly withdrawn sale", () => {
    renderPage("ended", 12);

    const total = screen.getByText("Total lots").nextElementSibling;
    expect(total).toHaveTextContent("10 lots2 withdrawn");
    expect(screen.queryByText("12 lots")).toBeNull();
    expect(screen.queryByRole("status", { name: "This sale was cancelled." })).toBeNull();
    expect(screen.getByText("Lots sold").nextElementSibling).toHaveTextContent("0 of 10");
  });
});
