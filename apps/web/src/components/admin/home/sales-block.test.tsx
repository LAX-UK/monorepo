import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { DEFAULT_HOME_URL_STATE, type HomeUrlState } from "@/lib/admin/home/home-url-state";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { PlainLink } from "@auction/ui/lax/link";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";
import { homeSalesFixture, homeSalesRead } from "./home-summary-fixtures";
import { SalesBlock } from "./sales-block";
import { blockerReasons, departmentSegments, orderSales, saleDates } from "./sales-block-model";

const all = homeSalesFixture({ live: "both", operator: true });
const read = (department = "all") => homeSalesRead(all, 5, department);
const STATE = DEFAULT_HOME_URL_STATE;

const draw = (props: Partial<React.ComponentProps<typeof SalesBlock>> = {}) =>
  render(
    <StaffTooltipProvider>
      <SalesBlock
        load={homeReady(read())}
        state={STATE}
        now={HOME_FIXTURE_NOW}
        rows={5}
        canCreate
        Link={PlainLink}
        StateLink={PlainLink}
        {...props}
      />
    </StaffTooltipProvider>,
  );

const withState = (over: Partial<HomeUrlState>): HomeUrlState => ({ ...STATE, ...over });

describe("Sales", () => {
  it("lists live sales first, with department, dates, publish progress and status", () => {
    draw();
    const list = screen.getByRole("region", { name: "Sales" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Coins, Medals and Banknotes");
    expect(items[0]).toHaveTextContent("Live");
    // The badge says Live, so the dates do not say it again.
    expect(items[0]).toHaveTextContent("Closes Mon 21 Dec");
    expect(items[0]).not.toHaveTextContent("Live · closes");
    const art = items.find((item) => item.textContent?.includes("Modern and Contemporary Art"));
    expect(art).toHaveTextContent("Paintings · Opens Thu 24 Dec, 10:00 GMT · In 3 days");
    expect(art).toHaveTextContent("96 of 120 published");
    expect(art).toHaveTextContent("2 blockers");
    expect(
      within(art as HTMLElement).getByRole("link", { name: "Modern and Contemporary Art" }),
    ).toHaveAttribute("href", "/admin/sales/art-jan");
  });

  it("draws at most the block's rows", () => {
    draw({ rows: 3 });
    expect(
      within(screen.getByRole("region", { name: "Sales" })).getAllByRole("listitem"),
    ).toHaveLength(3);
  });

  it("words the blockers as the design does", () => {
    const art = all.find((row) => row.saleId === "art-jan");
    if (!art) throw new Error("fixture");
    expect(blockerReasons(art, HOME_FIXTURE_NOW)).toEqual([
      "12 lots missing photos",
      "12 draft lots",
    ]);
    // Once the sale's start has passed, drafts are "past their start".
    expect(blockerReasons(art, new Date("2027-01-01T00:00:00Z"))).toEqual([
      "12 lots missing photos",
      "12 drafts past their start",
    ]);
  });

  it("marks ATG sales, and a sale with nothing blocking as Ready", () => {
    draw();
    const list = screen.getByRole("region", { name: "Sales" });
    const atg = within(list)
      .getAllByRole("listitem")
      .find((item) => item.textContent?.includes("Motor Cars"));
    expect(atg).toHaveTextContent("On ATG");
    expect(atg).toHaveTextContent("Ready");
  });

  it("keeps 'In 3 days' together so it stays on the date line on a phone", () => {
    const art = all.find((row) => row.saleId === "art-jan");
    if (!art) throw new Error("fixture");
    expect(saleDates(art, HOME_FIXTURE_NOW)).toContain("In\u00a03\u00a0days");
  });

  it("says 'Live now' for a live sale with no close time, never a date to be set", () => {
    const live = all.find((row) => row.live);
    if (!live) throw new Error("fixture");
    expect(saleDates({ ...live, closesAt: null }, HOME_FIXTURE_NOW)).toBe("Live now");
  });

  it("puts 'Live and coming up' under the title, and the footer is only All sales", () => {
    draw();
    const list = screen.getByRole("region", { name: "Sales" });
    const header = within(list).getByRole("heading", { name: "Sales" }).parentElement;
    expect(header).toHaveTextContent("Live and coming up");
    const link = within(list).getByRole("link", { name: "All sales" });
    expect(link).toHaveAttribute("href", "/admin/sales");
    expect(link.parentElement).not.toHaveTextContent("Live and coming up");
  });
});

describe("Sales department filter", () => {
  it("counts every live and coming-up sale, not the rows drawn, with the API's counts", () => {
    draw();
    const filter = screen.getByRole("navigation", { name: "Department" });
    // Nine sales in all; only five rows are drawn.
    expect(within(filter).getByRole("link", { name: /^All/ })).toHaveTextContent("All9");
    expect(within(filter).getByRole("link", { name: /Watches/ })).toHaveTextContent("2");
    expect(within(filter).getByRole("link", { name: /Paintings/ })).toHaveTextContent("2");
    expect(departmentSegments(read())[0]).toEqual({ slug: "all", label: "All", count: 9 });
  });

  it("offers a department that has sales beyond the first five", () => {
    draw();
    // Fine prints' only sale is the ninth; the filter still has it.
    expect(
      within(screen.getByRole("navigation", { name: "Department" })).getByRole("link", {
        name: /Fine prints/,
      }),
    ).toBeInTheDocument();
  });

  it("builds each link from the state, keeping the period and the band's department", () => {
    draw({ state: withState({ period: "7d", dept: "paintings", salesDept: "watches-clocks" }) });
    const filter = screen.getByRole("navigation", { name: "Department" });
    expect(within(filter).getByRole("link", { name: /Watches/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(filter).getByRole("link", { name: /^All/ })).toHaveAttribute(
      "href",
      "/admin?period=7d&dept=paintings&salesDept=all",
    );
    expect(within(filter).getByRole("link", { name: /Motor/ })).toHaveAttribute(
      "href",
      "/admin?period=7d&dept=paintings&salesDept=motor-cars",
    );
  });

  it("shows the chosen department's rows, as the API returned them", () => {
    draw({
      load: homeReady(read("paintings")),
      state: withState({ salesDept: "paintings" }),
    });
    const list = screen.getByRole("region", { name: "Sales" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(screen.getByRole("navigation", { name: "Department" })).getByRole("link", {
        name: /Paintings/,
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("falls back to All for a department that has no sale", () => {
    draw({ state: withState({ salesDept: "nope" }) });
    expect(
      within(screen.getByRole("navigation", { name: "Department" })).getByRole("link", {
        name: /^All/,
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("is not drawn for a single department", () => {
    const one = homeSalesRead(
      all.filter((row) => row.department === "paintings" || row.department === null),
      5,
      "all",
    );
    draw({ load: homeReady(one) });
    expect(screen.queryByRole("navigation", { name: "Department" })).toBeNull();
  });
});

describe("Sales toolbar", () => {
  it("shows New sale only to people who may create sales", () => {
    const { unmount } = draw();
    expect(screen.getByRole("link", { name: "New sale" })).toHaveAttribute(
      "href",
      "/admin/sales/new",
    );
    unmount();
    draw({ canCreate: false });
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
  });

  it("leaves out New sale beside the empty state's own 'Create your first sale'", () => {
    draw({ load: homeReady({ rows: [], total: 0, live: 0, departments: [] }) });
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
    expect(screen.getByRole("link", { name: "Create your first sale" })).toBeInTheDocument();
  });

  it("reserves the toolbar inside the card while loading, only for a viewer who will get New sale", () => {
    const creator = draw({ load: "loading" });
    const card = screen.getByRole("region", { name: "Sales" });
    expect(card).toHaveAttribute("aria-busy", "true");
    expect(card.querySelector("[aria-hidden] [class*='h-8']")).not.toBeNull();
    // Nothing sits outside the card.
    expect(creator.container.firstElementChild).toBe(card);
    creator.unmount();
    const reader = draw({ load: "loading", canCreate: false });
    expect(reader.container.querySelector("[class*='h-8']")).toBeNull();
  });

  it("draws New sale for real inside the failed card, and nothing extra for a viewer who cannot", () => {
    const failed = draw({ load: HOME_UNAVAILABLE });
    const card = screen.getByRole("region", { name: "Sales" });
    expect(within(card).getByRole("link", { name: "New sale" })).toBeInTheDocument();
    expect(failed.container.querySelector("[class*='h-8'][aria-hidden]")).toBeNull();
    failed.unmount();
    const reader = draw({ load: HOME_UNAVAILABLE, canCreate: false });
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
    // The card is the only thing there: no toolbar, no placeholder for one.
    expect(reader.container.firstElementChild?.tagName).toBe("SECTION");
  });

  it("puts the filter and New sale inside the Sales card", () => {
    draw();
    const card = screen.getByRole("region", { name: "Sales" });
    expect(within(card).getByRole("navigation", { name: "Department" })).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "New sale" })).toBeInTheDocument();
  });
});

describe("Sales footer", () => {
  it("says 'Showing 5 of 9' beside All sales when the list is cut short", () => {
    draw();
    const link = screen.getByRole("link", { name: "All sales" });
    expect(link.parentElement).toHaveTextContent("Showing 5 of 9");
  });

  it("counts the department in view", () => {
    draw({
      load: homeReady(homeSalesRead(all, 1, "paintings")),
      state: withState({ salesDept: "paintings" }),
      rows: 1,
    });
    expect(screen.getByRole("link", { name: "All sales" }).parentElement).toHaveTextContent(
      "Showing 1 of 2",
    );
  });

  it("says nothing about counts when every sale is drawn", () => {
    draw({ load: homeReady(homeSalesRead(all, 20, "all")), rows: 20 });
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.getByRole("link", { name: "All sales" })).toBeInTheDocument();
  });
});

describe("Sales states", () => {
  it("orders live first, keeping the rest in the order they came", () => {
    const shuffled = [...all].reverse();
    expect(
      orderSales(shuffled)
        .slice(0, 2)
        .every((row) => row.live),
    ).toBe(true);
  });

  it("has empty copy per permission", () => {
    const empty = homeReady({ rows: [], total: 0, live: 0, departments: [] });
    const creator = draw({ load: empty });
    const card = screen.getByRole("region", { name: "Sales" });
    expect(card).toHaveTextContent("No sales yet");
    expect(card).toHaveTextContent(
      "Create a sale, add its lots, then publish it. Live and upcoming sales appear here with what still needs doing.",
    );
    expect(within(card).getByRole("link", { name: "Create your first sale" })).toHaveAttribute(
      "href",
      "/admin/sales/new",
    );
    creator.unmount();
    draw({ load: empty, canCreate: false });
    const other = screen.getByRole("region", { name: "Sales" });
    expect(other).toHaveTextContent(
      "Live and upcoming sales appear here with what still needs doing.",
    );
    expect(other).not.toHaveTextContent("Create a sale");
    expect(within(other).queryByRole("link", { name: "Create your first sale" })).toBeNull();
  });

  it("fails on its own with Try again, loads as a skeleton, and is absent when refused", () => {
    const failed = draw({
      load: HOME_UNAVAILABLE,
      retry: <button type="button">Try again</button>,
    });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sales could not load");
    expect(alert).toHaveTextContent(
      "The rest of Home is up to date. Try again, or open the sales list.",
    );
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    failed.unmount();
    const loading = draw({ load: "loading" });
    expect(screen.getByRole("region", { name: "Sales" })).toHaveAttribute("aria-busy", "true");
    loading.unmount();
    expect(draw({ load: HOME_FORBIDDEN }).container).toBeEmptyDOMElement();
  });
});
