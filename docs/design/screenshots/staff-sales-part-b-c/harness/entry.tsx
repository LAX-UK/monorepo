import { SalesStaffList } from "@/components/admin/sales/sales-staff-list";
import { applySalesLensBadges } from "@/lib/admin/apply-sales-lens-badges";
import { saleLensItems } from "@/lib/admin/catalog/sales-lenses";
import { salesAttention, salesMetrics, salesViews } from "@/lib/admin/sales/sales-staff-list.vm";
import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { createRoot } from "react-dom/client";

const mode = new URLSearchParams(location.search).get("mode") ?? "after";
const scene = new URLSearchParams(location.search).get("scene") ?? "list";
const lens = new URLSearchParams(location.search).get("lens") ?? "all";

const row = (
  id: string,
  title: string,
  status: SalesStaffRow["status"],
  over: Partial<SalesStaffRow> = {},
): SalesStaffRow => ({
  id,
  title,
  coverImageUrl: null,
  statusCode: "draft",
  status,
  delivery: "Online",
  saleroom: false,
  lotCount: 40,
  line: {
    facts: [
      { text: "Online", tone: "default" },
      { text: "40 lots", tone: "default" },
    ],
    notes: [],
  },
  when: { phoneLabel: "Starts", phoneAt: "2026-12-20T10:00:00.000Z", endsNote: null },
  startsAt: "2026-12-20T10:00:00.000Z",
  endsAt: "2026-12-22T19:00:00.000Z",
  addedAt: "2026-11-01T09:00:00.000Z",
  href: `/admin/sales/${id}`,
  editHref: null,
  publicHref: `/sales/${id}`,
  canDelete: false,
  ...over,
});

const ROWS: SalesStaffRow[] = [
  row("1", "Winter Fine Art", { label: "Live", tone: "success", shape: "dot" } as never, {
    startsAt: "2026-12-12T10:00:00.000Z",
    endsAt: "2026-12-28T19:00:00.000Z",
  }),
  row("2", "Spring Contemporary", { label: "Upcoming", tone: "info", shape: "ring" } as never),
  row("3", "Modern British Prints", { label: "Draft", tone: "neutral", shape: "ring" } as never, {
    line: {
      facts: [
        { text: "Online", tone: "default" },
        { text: "No lots yet", tone: "default" },
      ],
      notes: [],
    },
    lotCount: 0,
  }),
  row("4", "Autumn Watches", { label: "Ended", tone: "neutral", shape: "check" } as never, {
    startsAt: "2026-10-12T10:00:00.000Z",
    endsAt: "2026-10-14T19:00:00.000Z",
  }),
  row("5", "Summer Silver", { label: "Cancelled", tone: "neutral", shape: "alert" } as never, {
    startsAt: "2026-07-12T10:00:00.000Z",
    endsAt: "2026-07-14T19:00:00.000Z",
  }),
];

const COUNTS =
  mode === "before"
    ? { all: 16, upcoming: 2, live: 1, closed: 7, settled: 3, setup: 1 }
    : { all: 16, drafts: 3, upcoming: 2, live: 1, ended: 9, cancelled: 1 };
const EMPTY_COUNTS =
  mode === "before"
    ? { all: 0, upcoming: 0, live: 0, closed: 0, settled: 0, setup: 0 }
    : { all: 0, drafts: 0, upcoming: 0, live: 0, ended: 0, cancelled: 0 };

const empty = scene === "empty";
const search = lens === "all" ? {} : { lens };
const lenses = applySalesLensBadges(
  saleLensItems(search),
  (empty ? EMPTY_COUNTS : COUNTS) as never,
);
// `filtered` follows the page: main counts a tab among the filters (hasListFilters includes the
// lifecycle and status); this branch counts only what narrows a tab.
const SUMMARY = {
  activeCount: 1,
  atgActiveCount: 0,
  upcomingCount: 2,
  atgUpcomingCount: 0,
  draftCount: 3,
  draftNeedsSetupCount: 1,
  draftSetup: { noLotsCount: 1, noVenueCount: 0, saleId: null },
  completedCount: 9,
  avgLotsPerSale: 30,
  totalHammerValue: "184000.00",
  atgHammerValue: "0.00",
  nextSaleStartsAt: "2026-12-20T10:00:00.000Z",
  lensCounts: COUNTS,
} as never;
const filtered = mode === "before" && empty && lens !== "all";

function App() {
  const props = {
    rows: empty ? [] : ROWS,
    search,
    views: salesViews(lenses),
    activeLens: lens as never,
    attention: empty ? [] : salesAttention({}, SUMMARY, null, true),
    metrics: empty
      ? salesMetrics({}, {
          ...SUMMARY,
          activeCount: 0,
          upcomingCount: 0,
          draftCount: 0,
          draftNeedsSetupCount: 0,
        } as never)
      : salesMetrics({}, SUMMARY),
    filterChips: [],
    pageSize: 50,
    pagination: null,
    canManageSales: true,
    exportFilters: {},
    loadFailed: false,
    filtered,
    nextSaleStartsAt: mode === "after" ? "2026-12-20T10:00:00.000Z" : undefined,
  };
  return (
    <StaffTooltipProvider>
      <div className="bg-staff-canvas p-4 md:p-6">
        <SalesStaffList {...(props as never)} />
      </div>
    </StaffTooltipProvider>
  );
}
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
