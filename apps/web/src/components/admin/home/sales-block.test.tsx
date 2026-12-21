import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SalesBlock, salesDepartmentHref } from "./sales-block";
import {
  blockerReasons,
  canCreateSales,
  departmentSegments,
  orderSales,
  saleDates,
} from "./sales-block-model";
import { WORK_SECTIONS_NOW, liveAndUpcomingSales } from "./work-sections-fixtures";
import { HarnessLink } from "./work-sections-harness";

const rows = liveAndUpcomingSales("clerk", { twoLive: true });

const draw = (props: Partial<React.ComponentProps<typeof SalesBlock>> = {}) =>
  render(
    <StaffTooltipProvider>
      <SalesBlock
        load={homeReady(rows)}
        now={WORK_SECTIONS_NOW}
        canCreateSale
        Link={HarnessLink as never}
        {...props}
      />
    </StaffTooltipProvider>,
  );

describe("Sales", () => {
  it("lists live sales first, with department, dates, publish progress and status", () => {
    draw();
    const list = screen.getByRole("region", { name: "Sales" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Coins, Medals and Banknotes");
    expect(items[0]).toHaveTextContent("Live");
    expect(items[0]).toHaveTextContent("Live · closes Mon 21 Dec");
    const art = items.find((item) => item.textContent?.includes("Modern and Contemporary Art"));
    expect(art).toHaveTextContent("Paintings · Opens Thu 24 Dec, 10:00 GMT · In 3 days");
    expect(art).toHaveTextContent("96 of 120 published");
    expect(art).toHaveTextContent("2 blockers");
    expect(
      within(art as HTMLElement).getByRole("link", { name: "Modern and Contemporary Art" }),
    ).toHaveAttribute("href", "/admin/sales/art-jan");
  });

  it("words the blockers as the design does", () => {
    const art = rows.find((row) => row.saleId === "art-jan");
    if (!art) throw new Error("fixture");
    expect(blockerReasons(art, WORK_SECTIONS_NOW)).toEqual([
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
    const art = rows.find((row) => row.saleId === "art-jan");
    if (!art) throw new Error("fixture");
    expect(saleDates(art, WORK_SECTIONS_NOW)).toContain("In\u00a03\u00a0days");
  });

  it("filters by department with counts, and links keep the choice in the URL", () => {
    draw({ department: "paintings" });
    const filter = screen.getByRole("navigation", { name: "Department" });
    expect(within(filter).getByRole("link", { name: /^All/ })).toHaveTextContent("All5");
    expect(within(filter).getByRole("link", { name: /Paintings/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(filter).getByRole("link", { name: /Paintings/ })).toHaveAttribute(
      "href",
      "/admin?salesDept=paintings",
    );
    const list = screen.getByRole("region", { name: "Sales" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(salesDepartmentHref("all")).toBe("/admin");
    expect(departmentSegments(rows)[0]).toEqual({ slug: "all", label: "All", count: 6 });
  });

  it("falls back to All for an unknown department", () => {
    draw({ department: "nope" });
    const filter = screen.getByRole("navigation", { name: "Department" });
    expect(within(filter).getByRole("link", { name: /^All/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows New sale only to people who may create sales", () => {
    const { unmount } = draw();
    expect(screen.getByRole("link", { name: "New sale" })).toHaveAttribute(
      "href",
      "/admin/sales/new",
    );
    unmount();
    draw({ canCreateSale: false });
    expect(screen.queryByRole("link", { name: "New sale" })).toBeNull();
    expect(canCreateSales(["sales_manager"])).toBe(true);
    expect(canCreateSales(["saleroom_clerk"])).toBe(false);
    expect(canCreateSales(["read_only"])).toBe(false);
    expect(canCreateSales(["finance"])).toBe(false);
  });

  it("ends in All sales with the live-and-coming-up line", () => {
    draw();
    const list = screen.getByRole("region", { name: "Sales" });
    expect(list).toHaveTextContent("Live and coming up");
    expect(within(list).getByRole("link", { name: "All sales" })).toHaveAttribute(
      "href",
      "/admin/sales",
    );
  });

  it("orders live first, keeping the rest in the order they came", () => {
    const shuffled = [...rows].reverse();
    expect(
      orderSales(shuffled)
        .slice(0, 2)
        .every((row) => row.live),
    ).toBe(true);
  });

  it("has empty copy per permission", () => {
    const creator = draw({ load: homeReady([]) });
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
    draw({ load: homeReady([]), canCreateSale: false });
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
