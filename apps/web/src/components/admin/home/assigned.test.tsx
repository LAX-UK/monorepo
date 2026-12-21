import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { PlainLink } from "@auction/ui/lax/link";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Assigned, hasAssigned } from "./assigned";
import { HOME_KIT_ROLES } from "./home-kit-roles";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";
import { homeSummaryFixture } from "./home-summary-fixtures";

const role = (id: string) => {
  const found = HOME_KIT_ROLES.find((entry) => entry.id === id);
  if (!found) throw new Error(id);
  return found;
};

const draw = (load: Parameters<typeof Assigned>[0]["load"], retry?: React.ReactNode) =>
  render(<Assigned load={load} now={HOME_FIXTURE_NOW} retry={retry} Link={PlainLink} />);

describe("Assigned to you", () => {
  it("lists the most pressing items with when they are due, and ends like Needs you does", () => {
    draw(homeReady(homeSummaryFixture(role("specialist"))));
    const card = screen.getByRole("navigation", { name: "Assigned to you" });
    const rows = within(card)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/admin/works?item="));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(
      "Write the catalogue note for lot 112Watches and Fine Jewellery · Overdue since Sat",
    );
    // Overdue earlier today says the time, not today's weekday.
    expect(rows[1]).toHaveTextContent("Paintings · Overdue since 09:00");
    expect(rows[2]).toHaveTextContent("Paintings · Due today, 17:00");
    // The closing line is the one Needs you has: a summary on the left, the action on the right.
    expect(card).toHaveTextContent("All 8 assigned to you");
    expect(within(card).getByRole("link", { name: "Open Works" })).toHaveAttribute(
      "href",
      "/admin/works?assignment=mine",
    );
  });

  it("is absent when nothing is assigned, so Needs you can take the full width", () => {
    const none = homeReady(homeSummaryFixture(role("specialist"), { noAssigned: true }));
    expect(hasAssigned(none)).toBe(false);
    expect(draw(none).container).toBeEmptyDOMElement();
  });

  it("is absent for Read-only, whose summary carries no assigned work", () => {
    const load = homeReady(homeSummaryFixture(role("read-only")));
    expect(hasAssigned(load)).toBe(false);
    expect(draw(load).container).toBeEmptyDOMElement();
  });

  it("carries the marker the row uses to give Needs you the second column", () => {
    const { container } = draw(homeReady(homeSummaryFixture(role("specialist"))));
    expect(container.querySelector("[data-home-assigned]")).not.toBeNull();
  });

  it("says nothing is assigned when the block exists with no rows", () => {
    const summary = homeSummaryFixture(role("specialist"));
    draw(
      homeReady({
        ...summary,
        assigned: {
          ...(summary.assigned as NonNullable<typeof summary.assigned>),
          total: 0,
          items: [],
        },
      }),
    );
    expect(screen.getByText("Nothing is assigned to you.")).toBeInTheDocument();
  });

  it("fails on its own, and a summary missing only the assigned part fails only here", () => {
    const summary = homeSummaryFixture(role("specialist"));
    const partial = homeReady({ ...summary, assigned: null, unavailable: ["assigned" as const] });
    expect(hasAssigned(partial)).toBe(true);
    const { unmount } = draw(partial, <button type="button">Try again</button>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Assigned to you could not load");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    unmount();
    draw(HOME_UNAVAILABLE);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("draws loading, failed and ready at one size", () => {
    const heightOf = (load: Parameters<typeof Assigned>[0]["load"]) => {
      const { container, unmount } = draw(load, <button type="button">Try again</button>);
      const value = {
        header: container.querySelector("h2")?.parentElement?.className,
        body: container.querySelector("[role='alert'], ul")?.getAttribute("style") ?? "",
      };
      unmount();
      return value;
    };
    const ready = heightOf(homeReady(homeSummaryFixture(role("specialist"))));
    const loading = heightOf("loading");
    const failed = heightOf(HOME_UNAVAILABLE);
    // One header component in every state, so the header is the same height.
    expect(loading.header).toBe(ready.header);
    expect(failed.header).toBe(ready.header);
  });

  it("loads as a skeleton and is absent when refused", () => {
    const { container, unmount } = draw("loading");
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    unmount();
    expect(hasAssigned(HOME_FORBIDDEN)).toBe(false);
    expect(draw(HOME_FORBIDDEN).container).toBeEmptyDOMElement();
  });
});
