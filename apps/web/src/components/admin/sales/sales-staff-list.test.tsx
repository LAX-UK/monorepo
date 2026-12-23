import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import { expectRowOpensPage, resetRowLinks, rowOf } from "@/test/row-link";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesStaffList, type SalesStaffListProps } from "./sales-staff-list";

vi.mock("@/components/exports/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/link", async () => (await import("@/test/row-link")).nextLinkMock());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/sales",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/exports/export-jobs-provider", () => ({
  useExportJobs: () => ({ startExport: vi.fn(), jobs: [] }),
}));

function sale(id: string, title: string): SalesStaffRow {
  return {
    id,
    title,
    coverImageUrl: null,
    statusCode: "draft",
    status: { label: "Draft", tone: "neutral", shape: "ring" },
    delivery: "Online",
    saleroom: false,
    lotCount: 12,
    line: {
      facts: [
        { text: "Online", tone: "default" },
        { text: "12 lots", tone: "default", hideAtLg: true },
      ],
      notes: [],
    },
    when: { phoneLabel: "Starts", phoneAt: "2026-11-20T18:00:00.000Z", endsNote: null },
    startsAt: "2026-11-20T18:00:00.000Z",
    endsAt: null,
    addedAt: "2026-11-01T09:00:00.000Z",
    href: `/admin/sales/${id}`,
    editHref: `/admin/sales/${id}/edit`,
    publicHref: `/sales/${id}`,
    canDelete: false,
  };
}

function renderList(patch: Partial<SalesStaffListProps> = {}) {
  const props: SalesStaffListProps = {
    rows: [sale("sale_1", "Autumn Contemporary"), sale("sale_2", "Winter Prints")],
    search: { lens: "upcoming", sort: "startAsc", offset: "50" },
    views: [],
    activeLens: "upcoming",
    attention: [],
    metrics: [],
    filterChips: [],
    pageSize: 50,
    pagination: null,
    canManageSales: false,
    exportFilters: {},
    listError: null,
    filtered: true,
    ...patch,
  };
  return render(
    <StaffTooltipProvider>
      <SalesStaffList {...props} />
    </StaffTooltipProvider>,
  );
}

const IN_LIST = "?list=lens%3Dupcoming%26sort%3DstartAsc%26offset%3D50";

describe("SalesStaffList", () => {
  beforeEach(resetRowLinks);

  it("opens a sale's page from its row, keeping the list for Previous, Next and Back", () => {
    renderList();
    expectRowOpensPage({
      title: /Autumn Contemporary/,
      href: `/admin/sales/sale_1${IN_LIST}`,
      background: "Draft",
    });
  });

  it("has no quick-view panel any more", () => {
    renderList({ search: { sale: "sale_1" } });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // An old `?sale=` is not part of the list a record remembers.
    expect(
      within(rowOf(/Winter Prints/))
        .getAllByRole("link", { name: /Winter Prints/ })[0]
        ?.getAttribute("href"),
    ).toBe("/admin/sales/sale_2");
  });
  it("shows an ATG sale's own state, where it runs and what staff should know", () => {
    const atgRow: SalesStaffRow = {
      ...sale("sale_atg", "Fine Watches"),
      status: { label: "Changed on ATG", tone: "warning", shape: "alert" },
      line: {
        facts: [
          { text: "Watches", tone: "default" },
          { text: "On ATG", tone: "default" },
          { text: "140 lots", tone: "default", hideAtLg: true },
        ],
        notes: [
          {
            text: "Not published on ATG · last checked Sat 12 Dec, 09:58 GMT",
            tone: "warning",
          },
        ],
      },
      endsAt: "2026-12-15T19:00:00.000Z",
      when: {
        phoneLabel: "First lot ends",
        phoneAt: "2026-12-15T19:00:00.000Z",
        endsNote: "First lot ends",
      },
    };
    renderList({ rows: [atgRow] });
    const row = rowOf(/Fine Watches/);
    expect(within(row).getAllByText("Changed on ATG").length).toBeGreaterThan(0);
    expect(within(row).getAllByText(/Not published on ATG/).length).toBeGreaterThan(0);
    expect(within(row).getAllByText("On ATG").length).toBeGreaterThan(0);
    expect(within(row).getAllByText("First lot ends").length).toBeGreaterThan(0);
    expect(within(row).queryByText("ATG")).not.toBeInTheDocument();
  });
});
