import {
  PersonalDashboard,
  type PersonalDashboardProps,
} from "@/components/admin/personal-dashboard/personal-dashboard";
import { DEFAULT_DASHBOARD_WIDGETS } from "@/lib/admin/dashboard-widgets.vm";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/socket", () => ({
  getSocket: () => ({ emit: vi.fn(), on: vi.fn(), off: vi.fn() }),
}));

const payment: AdminWorkItem = {
  id: "payment:pay-1",
  kind: "payment_manual_review",
  domain: "finance",
  title: "Harbour at dusk",
  subtitle: "£4,200.00 · Eleanor Pereira",
  href: "/admin/payments/pay-1",
  saleId: null,
  createdAt: "2026-07-27T10:00:00.000Z",
  sourceUpdatedAt: "2026-07-27T10:00:00.000Z",
  dueAt: null,
  severity: "critical",
  assignedToUserId: null,
  actions: ["capture", "refund"],
};

function props(overrides: Partial<PersonalDashboardProps> = {}): PersonalDashboardProps {
  return {
    now: new Date("2026-12-09T10:00:00.000Z"),
    title: "Works",
    actorUserId: "user-1",
    staffRoles: ["administrator"],
    widgets: DEFAULT_DASHBOARD_WIDGETS,
    primaryAction: { href: "/admin/payments", label: "Review payments" },
    workInbox: {
      status: "ready",
      data: {
        items: [payment],
        nextCursor: null,
        counts: { total: 1, urgent: 1, byDomain: { finance: 1 } as never },
      },
    },
    workAreas: ["finance", "compliance"],
    area: "all",
    assignment: "all",
    periodDays: 30,
    metrics: [{ id: "live-lots", label: "Live lots", value: "12", href: "/admin/lots" }],
    metricsPeriod: "Now, with trends over the last 30 days",
    saleReadiness: {
      status: "empty",
      data: { rows: [], bidsPerMinute: 0, activeSaleroomSessions: 0 },
      message: "No upcoming sales.",
    },
    activeLotIds: [],
    activity: [],
    ...overrides,
  };
}

function renderDashboard(overrides?: Partial<PersonalDashboardProps>) {
  return render(
    <StaffTooltipProvider>
      <PersonalDashboard {...props(overrides)} />
    </StaffTooltipProvider>,
  );
}

describe("PersonalDashboard", () => {
  it("shows the London day above the title, and the metric strip at the display size", () => {
    renderDashboard({ now: new Date("2026-12-09T23:30:00.000Z") });
    expect(screen.getByText("Wednesday 9 December")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 1, name: "Works" });
    expect(heading).toBeInTheDocument();
    const strip = screen.getByRole("region", { name: "Your numbers" });
    expect(strip.innerHTML).toContain("@min-[12rem]:text-lax-24");
  });

  it("puts the work first, then the numbers, then recent activity", () => {
    renderDashboard();
    const work = screen.getByRole("region", { name: "Your work" });
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    const activity = screen.getByRole("region", { name: "Recent activity" });
    expect(work.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      numbers.compareDocumentPosition(activity) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("marks urgent work and names its area in words", () => {
    renderDashboard();
    const work = screen.getByRole("region", { name: "Your work" });
    expect(within(work).getAllByText("Harbour at dusk").length).toBeGreaterThan(0);
    expect(within(work).getAllByText("Urgent").length).toBeGreaterThan(0);
    expect(within(work).getAllByText("Finance").length).toBeGreaterThan(0);
    expect(within(work).queryByText("finance")).toBeNull();
  });

  it("gives every row its actions menu instead of inline buttons", () => {
    renderDashboard();
    expect(
      screen.getAllByRole("button", { name: "Actions for Harbour at dusk" }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Release for checkout" })).toBeNull();
  });

  it("says nothing needs the person when the inbox is empty", () => {
    renderDashboard({
      workInbox: {
        status: "empty",
        data: {
          items: [],
          nextCursor: null,
          counts: { total: 0, urgent: 0, byDomain: {} as never },
        },
        message: "No individual work items need action right now.",
      },
    });
    expect(screen.getByText("Nothing needs you right now")).toBeTruthy();
  });

  it("keeps one primary action in the header", () => {
    renderDashboard();
    expect(screen.getByRole("link", { name: "Review payments" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Customise" })).toBeTruthy();
  });

  it("leaves out the numbers when the role has none", () => {
    renderDashboard({ metrics: [] });
    expect(screen.queryByRole("region", { name: "Your numbers" })).toBeNull();
  });

  describe("the LAX Auctions strip", () => {
    const ready = {
      status: "ready" as const,
      data: {
        recordingStarted: true as const,
        recordedFrom: "2026-11-02T00:00:00.000Z",
        weekStart: "2026-12-07",
        monthStart: "2026-12-01",
        joined: { week: 4, month: 23 },
        existing: { week: 7, month: 31 },
      },
    };
    const strip = () => screen.getByRole("region", { name: "LAX Auctions" });

    it("sits straight after Your numbers and before the saleroom blocks", () => {
      renderDashboard({ laxAuctions: ready });
      const numbers = screen.getByRole("region", { name: "Your numbers" });
      const lax = strip();
      const activity = screen.getByRole("region", { name: "Recent activity" });
      expect(numbers.compareDocumentPosition(lax) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(lax.compareDocumentPosition(activity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows the caption, both counts with their month hints, and the same display figures", () => {
      renderDashboard({ laxAuctions: ready });
      const lax = strip();
      expect(
        within(lax).getByText("LAX Auctions this week, from Mon 7 Dec. Recorded from Mon 2 Nov."),
      ).toBeTruthy();
      expect(within(lax).getByText("23 this month")).toBeTruthy();
      expect(within(lax).getByText("31 this month")).toBeTruthy();
      expect(lax.innerHTML).toContain("@min-[12rem]:text-lax-24");
    });

    it("links each count to Clients with the summary's dates, and the action to the team view", () => {
      renderDashboard({ laxAuctions: ready });
      const lax = strip();
      expect(
        within(lax)
          .getAllByRole("link")
          .map((a) => a.getAttribute("href")),
      ).toEqual([
        "/admin/clients?laxAuctions=joined",
        "/admin/clients?laxAuctions=joined&createdFrom=2026-12-07",
        "/admin/clients?laxAuctions=existing&laxFirstFrom=2026-12-07",
      ]);
      expect(within(lax).getByRole("link", { name: "Open in Clients" })).toBeTruthy();
    });

    it("shows zero without a link", () => {
      renderDashboard({
        laxAuctions: {
          ...ready,
          data: { ...ready.data, joined: { week: 0, month: 0 }, existing: { week: 0, month: 2 } },
        },
      });
      const lax = strip();
      expect(within(lax).getAllByRole("link")).toHaveLength(1);
      expect(within(lax).getAllByText("0")).toHaveLength(2);
    });

    it("shows a dash and 'Couldn't load' when the summary failed, and the rest of the page stays", () => {
      renderDashboard({
        laxAuctions: { status: "unavailable", message: "x", retryable: true },
      });
      const lax = strip();
      expect(within(lax).getAllByText("Couldn't load")).toHaveLength(2);
      expect(within(lax).getAllByText("No data")).toHaveLength(2);
      expect(screen.getByRole("region", { name: "Your numbers" })).toBeTruthy();
    });

    it("is not drawn until recording has started", () => {
      renderDashboard({ laxAuctions: { status: "not-started" } });
      expect(screen.queryByRole("region", { name: "LAX Auctions" })).toBeNull();
      cleanup();
      renderDashboard();
      expect(screen.queryByRole("region", { name: "LAX Auctions" })).toBeNull();
    });

    it("is not drawn when hidden from Customise", () => {
      renderDashboard({
        laxAuctions: ready,
        widgets: DEFAULT_DASHBOARD_WIDGETS.map((w) =>
          w.id === "lax-auctions" ? { ...w, hidden: true } : w,
        ),
      });
      expect(screen.queryByRole("region", { name: "LAX Auctions" })).toBeNull();
    });

    it("is not drawn for a viewer whose widgets do not include it, even with numbers passed", () => {
      renderDashboard({
        laxAuctions: ready,
        widgets: DEFAULT_DASHBOARD_WIDGETS.filter((w) => w.id !== "lax-auctions"),
      });
      expect(screen.queryByRole("region", { name: "LAX Auctions" })).toBeNull();
    });

    it("shows on the Overview even when Your numbers is hidden", () => {
      renderDashboard({
        laxAuctions: ready,
        widgets: DEFAULT_DASHBOARD_WIDGETS.map((w) =>
          w.id === "kpi-band" ? { ...w, hidden: true } : w,
        ),
      });
      expect(screen.queryByRole("region", { name: "Your numbers" })).toBeNull();
      expect(strip()).toBeTruthy();
    });
  });

  describe("the Sales on ATG card", () => {
    const atgQueues = [
      {
        id: "atg-ready_to_close",
        label: "sale has finished bidding on ATG",
        count: 1,
        href: "/admin/sales/s1/atg",
        tone: "warning" as const,
      },
    ];

    it("is left out while the work inbox is shown, which lists the same items as rows", () => {
      renderDashboard({ atgQueues });
      expect(screen.queryByRole("region", { name: "Sales on ATG" })).toBeNull();
    });

    it("shows where the inbox is hidden from Customise", () => {
      renderDashboard({
        atgQueues,
        widgets: DEFAULT_DASHBOARD_WIDGETS.map((w) =>
          w.id === "my-queue" ? { ...w, hidden: true } : w,
        ),
      });
      const card = screen.getByRole("region", { name: "Sales on ATG" });
      expect(within(card).getByText("sale has finished bidding on ATG")).toBeTruthy();
    });

    it("shows where the inbox could not load, so the items are not lost", () => {
      renderDashboard({
        atgQueues,
        workInbox: {
          status: "unavailable",
          message: "Could not load your work inbox.",
          retryable: true,
        },
      });
      expect(screen.getByRole("region", { name: "Sales on ATG" })).toBeTruthy();
    });

    it("is not drawn at all when nothing waits", () => {
      renderDashboard({ atgQueues: [] });
      expect(screen.queryByRole("region", { name: "Sales on ATG" })).toBeNull();
    });
  });

  it("shows Works the same sections as Home, with only its title and description changed", () => {
    const sections = () =>
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    const home = renderDashboard({ title: "Home" });
    const homeSections = sections();
    const homeButtons = screen.getAllByRole("button").map((b) => b.textContent);
    home.unmount();

    renderDashboard({
      title: "Works",
      pageName: "Works",
      description: "Every open task in your areas, then the numbers and what changed.",
    });
    expect(screen.getByRole("heading", { level: 1, name: "Works" })).toBeInTheDocument();
    expect(
      screen.getByText("Every open task in your areas, then the numbers and what changed."),
    ).toBeInTheDocument();
    expect(sections()).toEqual(homeSections);
    expect(sections()).toEqual(expect.arrayContaining(["Your work", "Recent activity"]));
    expect(screen.getByLabelText("Your numbers")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(homeButtons);
    expect(screen.getByRole("button", { name: /customise/i })).toBeInTheDocument();
  });

  it("names the screen in a load warning", () => {
    renderDashboard({
      title: "Works",
      pageName: "Works",
      loadWarning: "Could not load work inbox.",
    });
    expect(screen.getByText("Some of Works could not load")).toBeInTheDocument();
  });
});
