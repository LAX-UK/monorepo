import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Assigned, hasAssigned } from "./assigned";
import { WORK_SECTIONS_NOW, workSectionLoaders } from "./work-sections-fixtures";
import { HarnessLink } from "./work-sections-harness";

type Viewer = Parameters<typeof workSectionLoaders>[0];

async function summaryFor(viewer: Viewer) {
  const load = await workSectionLoaders(viewer, "ready").summary();
  if (load.status !== "ready") throw new Error("fixture");
  return load.data;
}

const draw = (load: Parameters<typeof Assigned>[0]["load"], retry?: React.ReactNode) =>
  render(
    <Assigned load={load} now={WORK_SECTIONS_NOW} Link={HarnessLink as never} retry={retry} />,
  );

describe("Assigned to you", () => {
  it("lists the most pressing items with when they are due, and links to all of them", async () => {
    draw(homeReady(await summaryFor("specialist")));
    const card = screen.getByRole("navigation", { name: "Assigned to you" });
    const rows = within(card)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/admin/works?item="));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(
      "Write the catalogue note for lot 112Watches and Fine Jewellery · Overdue since Sat",
    );
    expect(rows[1]).toHaveTextContent("Paintings · Due today, 17:00");
    expect(rows[2]).toHaveTextContent("Due tomorrow");
    const all = within(card).getByRole("link", { name: "All 8" });
    expect(all).toHaveAttribute("href", "/admin/works?assignment=mine");
  });

  it("is absent when nothing is assigned, so Needs you can take the full width", async () => {
    const summary = await summaryFor("specialist");
    const none = homeReady({ ...summary, assigned: null });
    expect(hasAssigned(none)).toBe(false);
    expect(draw(none).container).toBeEmptyDOMElement();
  });

  it("is absent for Read-only, whose summary carries no assigned work", async () => {
    const load = homeReady(await summaryFor("readOnly"));
    expect(hasAssigned(load)).toBe(false);
    expect(draw(load).container).toBeEmptyDOMElement();
  });

  it("says nothing is assigned when the block exists with no rows", async () => {
    const summary = await summaryFor("specialist");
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

  it("fails on its own, and a summary missing only the assigned part fails only here", async () => {
    const summary = await summaryFor("specialist");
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

  it("loads as a skeleton and is absent when refused", () => {
    const { container, unmount } = draw("loading");
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    unmount();
    expect(hasAssigned(HOME_FORBIDDEN)).toBe(false);
    expect(draw(HOME_FORBIDDEN).container).toBeEmptyDOMElement();
  });
});
