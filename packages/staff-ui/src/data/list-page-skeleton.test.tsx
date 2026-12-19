import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListPageSkeleton, NeutralPageSkeleton } from "./list-page-skeleton.js";

describe("loading skeletons", () => {
  it("ListPageSkeleton shows the real title it is given, never 'Loading…'", () => {
    render(<ListPageSkeleton title="Orders" columns={["Order", "Status"]} />);
    expect(screen.getByRole("heading", { name: "Orders" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("Loading…");
  });

  it("ListPageSkeleton shows its description under the title, and none when it has none", () => {
    const { unmount } = render(
      <ListPageSkeleton title="Framing" description="The options." columns={["Name"]} />,
    );
    expect(screen.getByText("The options.")).toBeTruthy();
    unmount();
    render(<ListPageSkeleton title="Orders" columns={["Name"]} />);
    expect(screen.queryByText("The options.")).toBeNull();
  });

  it("ListPageSkeleton draws the search toolbar by default and with toolbar", () => {
    const search = (root: HTMLElement) => root.querySelectorAll(".h-control-sm").length;
    const byDefault = render(<ListPageSkeleton title="A" columns={["A"]} />).container;
    const explicit = render(<ListPageSkeleton title="A" columns={["A"]} toolbar />).container;
    expect(search(byDefault)).toBeGreaterThan(0);
    expect(search(explicit)).toBe(search(byDefault));
    expect(byDefault.innerHTML).toBe(explicit.innerHTML);
  });

  it("ListPageSkeleton leaves the toolbar out with toolbar={false}", () => {
    const { container } = render(<ListPageSkeleton title="A" columns={["A"]} toolbar={false} />);
    expect(container.querySelectorAll(".h-control-sm")).toHaveLength(0);
    expect(container.querySelector("table, [role='table'], [role='grid']")).toBeTruthy();
  });

  it("ListPageSkeleton rows follow density, comfortable by default", () => {
    const rows = (root: HTMLElement, height: string) => root.querySelectorAll(`.${height}`).length;
    const byDefault = render(<ListPageSkeleton title="A" columns={["A"]} />).container;
    const comfortable = render(
      <ListPageSkeleton title="A" columns={["A"]} density="comfortable" />,
    ).container;
    const compact = render(
      <ListPageSkeleton title="A" columns={["A"]} density="compact" />,
    ).container;
    expect(byDefault.innerHTML).toBe(comfortable.innerHTML);
    expect(rows(comfortable, "h-11")).toBeGreaterThan(0);
    expect(rows(compact, "h-9")).toBeGreaterThan(rows(comfortable, "h-9"));
    expect(rows(compact, "h-11")).toBeLessThan(rows(comfortable, "h-11"));
  });

  it("NeutralPageSkeleton has no heading and no title text", () => {
    render(<NeutralPageSkeleton />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(document.body.textContent).not.toContain("Loading…");
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
  });
});
