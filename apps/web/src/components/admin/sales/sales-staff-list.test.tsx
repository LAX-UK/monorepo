import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import { expectRowOpensPage, resetRowLinks, rowOf } from "@/test/row-link";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesStaffList, type SalesStaffListProps } from "./sales-staff-list";

vi.mock("@/components/exports/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/link", async () => (await import("@/test/row-link")).nextLinkMock());
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: nav.push, replace: nav.push }),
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
    loadFailed: false,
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

  describe("sorting", () => {
    const sortedHeader = () =>
      screen
        .getAllByRole("columnheader")
        .filter(
          (header) =>
            header.hasAttribute("aria-sort") && header.getAttribute("aria-sort") !== "none",
        )
        .map((header) => [header.textContent?.trim(), header.getAttribute("aria-sort")]);

    it("lets staff sort Starts, Ends and Added", () => {
      renderList({ activeLens: "drafts", search: { lens: "drafts" } });
      for (const name of ["Starts", "Ends", "Added"]) {
        expect(screen.getByRole("columnheader", { name })).toHaveAttribute("aria-sort");
      }
    });

    it.each([
      ["upcoming", "Starts", "ascending"],
      ["live", "Ends", "ascending"],
      ["ended", "Ends", "descending"],
      ["all", "Starts", "descending"],
      ["drafts", "Added", "descending"],
    ] as const)("opens the %s tab sorted by %s, %s", (lens, column, direction) => {
      renderList({ activeLens: lens, search: { lens } });
      expect(sortedHeader()).toEqual([[column, direction]]);
    });

    it("follows the sort in the URL over the tab's own", () => {
      renderList({ activeLens: "live", search: { lens: "live", sort: "endDesc" } });
      expect(sortedHeader()).toEqual([["Ends", "descending"]]);
    });

    it("shows the Added column from the start, so the Drafts tab's order is visible", () => {
      renderList({ activeLens: "drafts", search: { lens: "drafts" } });
      expect(screen.getByRole("columnheader", { name: "Added" })).toBeInTheDocument();
    });

    it("hides the Added column by default on the other tabs", () => {
      renderList({ activeLens: "upcoming", search: { lens: "upcoming" } });
      expect(screen.queryByRole("columnheader", { name: "Added" })).not.toBeInTheDocument();
    });
  });

  describe("an empty tab", () => {
    it.each([
      ["all", "No sales yet"],
      ["drafts", "No drafts."],
      ["upcoming", "Nothing scheduled yet."],
      ["live", "No sale is live right now."],
      ["ended", "No sale has ended yet."],
      ["cancelled", "No cancelled sales."],
    ] as const)("on the %s tab says its own words", (lens, title) => {
      renderList({ rows: [], filtered: false, activeLens: lens, search: { lens } });
      expect(screen.getByText(title)).toBeInTheDocument();
    });

    it("offers New sale once on Upcoming for staff who may create one", () => {
      renderList({ rows: [], filtered: false, canManageSales: true, activeLens: "upcoming" });
      expect(screen.getAllByRole("link", { name: "New sale" })).toHaveLength(1);
      expect(screen.getByText("Nothing scheduled yet.")).toBeInTheDocument();
    });

    it("offers no New sale to staff who may not create one", () => {
      renderList({ rows: [], filtered: false, activeLens: "upcoming", canManageSales: false });
      expect(screen.queryByRole("link", { name: "New sale" })).not.toBeInTheDocument();
    });

    it("names when the next sale starts on the Live tab, when there is one", () => {
      renderList({
        rows: [],
        filtered: false,
        activeLens: "live",
        search: { lens: "live" },
        nextSaleStartsAt: "2026-12-20T10:00:00.000Z",
      });
      expect(screen.getByText(/The next sale starts/)).toHaveTextContent(/20 Dec/);
    });

    it("says nothing about a next sale when none is known", () => {
      renderList({ rows: [], filtered: false, activeLens: "live", search: { lens: "live" } });
      expect(screen.queryByText(/The next sale starts/)).not.toBeInTheDocument();
    });

    it("says no sales match, not the tab's own words, when a search narrows it", () => {
      renderList({
        rows: [],
        filtered: true,
        activeLens: "live",
        search: { lens: "live", q: "x" },
      });
      expect(screen.getByText("No sales match")).toBeInTheDocument();
      expect(screen.queryByText("No sale is live right now.")).not.toBeInTheDocument();
    });
  });

  describe("when the sales could not be loaded", () => {
    it("keeps the title and the retry, and adds nothing when no filter is set", () => {
      renderList({ rows: [], loadFailed: true, filtered: false });
      expect(screen.getByText("We couldn't load the sales.")).toBeInTheDocument();
      expect(screen.queryByText("Sales could not load")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
      expect(screen.queryByText(/filters are kept/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Failed to load/)).not.toBeInTheDocument();
    });

    it("says the filters are kept when some are set", () => {
      renderList({ rows: [], loadFailed: true, filtered: true });
      expect(screen.getByText("Your filters are kept.")).toBeInTheDocument();
    });
  });

  describe("the filter sheet", () => {
    it("offers every way a sale is sold, hybrid included, and no note about the tabs", () => {
      renderList();
      fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
      for (const name of ["Online", "Onsite", "Hybrid"]) {
        expect(screen.getByRole("radio", { name })).toBeInTheDocument();
      }
      expect(screen.queryByText(/set by the tabs/)).not.toBeInTheDocument();
    });
  });

  describe("search and department", () => {
    const departmentOptions = [
      { value: "11111111-1111-4111-8111-111111111111", label: "Watches" },
      { value: "22222222-2222-4222-8222-222222222222", label: "Fine art" },
    ];

    it("names what the search covers", () => {
      renderList();
      expect(screen.getByPlaceholderText("Search title, department or ATG id")).toBeInTheDocument();
    });

    it("offers Department as a multi-select and applies the choice as one URL param", () => {
      nav.push.mockClear();
      renderList({ departmentOptions });
      fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Watches" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Fine art" }));
      fireEvent.click(screen.getByRole("button", { name: /Apply/ }));
      const target = decodeURIComponent(String(nav.push.mock.calls.at(-1)?.[0]));
      expect(target).toContain(
        "department=11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222",
      );
      expect(target).toContain("lens=upcoming");
    });

    it("shows the departments in force as checked", () => {
      renderList({
        departmentOptions,
        search: { lens: "upcoming", department: "22222222-2222-4222-8222-222222222222" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
      expect(screen.getByRole("checkbox", { name: "Fine art" })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Watches" })).not.toBeChecked();
    });

    it("has no Department section when the departments could not be read", () => {
      renderList();
      fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
      expect(screen.queryByText("Department")).not.toBeInTheDocument();
    });

    it("Reset all clears the department with the other filters", () => {
      nav.push.mockClear();
      renderList({
        departmentOptions,
        search: { lens: "live", department: "11111111-1111-4111-8111-111111111111", q: "x" },
        filterChips: [
          { id: "q", label: "Search: x", clearHref: "/admin/sales" },
          { id: "department", label: "Department: Watches", clearHref: "/admin/sales" },
        ],
      });
      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
      const target = String(nav.push.mock.calls.at(-1)?.[0]);
      expect(target).toContain("lens=live");
      expect(target).not.toContain("department");
    });
  });

  describe("Reset all", () => {
    const chips = [
      { id: "q", label: "Search: art", clearHref: "/admin/sales?lens=drafts&needsSetup=1" },
      { id: "needsSetup", label: "Needs setup", clearHref: "/admin/sales?lens=drafts&q=art" },
    ];

    it("clears Needs setup and keeps the Drafts tab", () => {
      nav.push.mockClear();
      renderList({
        activeLens: "drafts",
        search: { lens: "drafts", needsSetup: "1", q: "art" },
        filterChips: chips,
      });
      fireEvent.click(screen.getByRole("button", { name: "Reset all" }));
      const target = String(nav.push.mock.calls.at(-1)?.[0]);
      expect(target).toContain("lens=drafts");
      expect(target).not.toContain("needsSetup");
      expect(target).not.toContain("q=");
    });
  });

  it("names a test sale on its facts line on a phone, and as a badge in the table", () => {
    renderList({ rows: [{ ...sale("t1", "Spring Prints"), isTest: true }] });
    const phoneRow = screen.getAllByRole("listitem")[0] as HTMLElement;
    expect(within(phoneRow).getByText(/Test sale/)).toBeInTheDocument();
    expect(screen.getAllByText("Test").length).toBeGreaterThan(0);
  });
});
