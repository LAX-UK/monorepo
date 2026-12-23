import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable } from "../data/data-table.js";
import {
  ListPageSkeleton as ClientListPageSkeleton,
  NeutralPageSkeleton as ClientNeutralPageSkeleton,
} from "../data/list-page-skeleton.js";
import type { DataColumn } from "../data/types.js";
import { MetricStrip } from "../display/metric-strip.js";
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

  it("ListPageSkeleton takes columns as strings or with their width, alignment and breakpoint", () => {
    const { container } = render(
      <ListPageSkeleton
        title="A"
        toolbar={false}
        columns={[
          "Name",
          { header: "Lead time", width: "168px", hideBelow: "lg" },
          { header: "Price", width: "132px", numeric: true },
        ]}
      />,
    );
    const heads = [...container.querySelectorAll("th")];
    expect(heads.map((th) => th.textContent)).toEqual(["Name", "Lead time", "Price"]);
    expect(heads[0]?.getAttribute("style")).toBeNull();
    expect(heads[1]?.getAttribute("style")).toContain("168px");
    expect(heads[1]?.className).toContain("lg:table-cell");
    expect(heads[2]?.className).toContain("text-right");
  });

  it("ListPageSkeleton draws an action beside the title only with action", () => {
    const without = render(<ListPageSkeleton title="A" columns={["A"]} />).container;
    expect(without.querySelectorAll(".h-control-md.w-44")).toHaveLength(0);
    const withAction = render(<ListPageSkeleton title="A" columns={["A"]} action />).container;
    expect(withAction.querySelectorAll(".h-control-md.w-44")).toHaveLength(1);
  });

  it("ListPageSkeleton draws a footnote under the table, as a bar or as text", () => {
    const none = render(<ListPageSkeleton title="A" columns={["A"]} />).container;
    const bar = render(<ListPageSkeleton title="A" columns={["A"]} footnote />).container;
    expect(bar.querySelectorAll(".w-3\\/4")).toHaveLength(
      none.querySelectorAll(".w-3\\/4").length + 1,
    );
    render(<ListPageSkeleton title="A" columns={["A"]} footnote="Quoted above 80 cm." />);
    expect(screen.getByText("Quoted above 80 cm.")).toBeTruthy();
  });

  it("ListPageSkeleton with string columns and no new props is unchanged", () => {
    const a = render(<ListPageSkeleton title="A" columns={["A", "B"]} />).container;
    const b = render(
      <ListPageSkeleton title="A" columns={[{ header: "A" }, { header: "B" }]} action={false} />,
    ).container;
    expect(a.innerHTML).toBe(b.innerHTML);
  });

  it("ListPageSkeleton keeps the checkbox column of a selectable list, and adds nothing by default", () => {
    const cells = (root: HTMLElement) => root.querySelectorAll("thead th").length;
    const plain = render(<ListPageSkeleton title="A" columns={["A", "B"]} />).container;
    const selectable = render(
      <ListPageSkeleton title="A" columns={["A", "B"]} selectable />,
    ).container;
    expect(cells(selectable)).toBe(cells(plain) + 1);
    expect(selectable.querySelector("th")?.getAttribute("style")).toContain("44px");
  });

  // The skeleton is a server component, so it draws the table itself instead of calling
  // `DataTable`. These tests render the real `DataTable` in its loading state beside it and
  // require the same markup, so a change to the table's header or rows cannot leave it behind.
  it.each([1, 2, 3, 4])(
    "draws a summary of %i metrics as MetricStrip's loading state does",
    (count) => {
      const real = render(
        <MetricStrip
          label="Things summary, loading"
          period="x"
          items={[]}
          loading
          placeholders={count}
        />,
      ).container;
      const drawn = render(
        <ListPageSkeleton title="Things" columns={["A"]} metrics={count} />,
      ).container;
      const strip = (root: HTMLElement) => {
        const section = root.querySelector("section")?.cloneNode(true) as HTMLElement | undefined;
        // The period line holds a bar here and the caption there; compare everything under it.
        section?.querySelector("p")?.replaceChildren();
        return section?.outerHTML;
      };
      expect(strip(drawn)).toBe(strip(real));
    },
  );

  describe("draws the table exactly as DataTable's own loading state does", () => {
    const columns = [
      "Name",
      { header: "Status", width: "120px" },
      { header: "Price", width: "112px", numeric: true },
      { header: "Added", width: "184px", hideBelow: "lg" as const },
      { header: "Region", hideBelow: "md" as const },
      { header: "Actions", width: "56px", headerHidden: true },
    ];
    const real = (density: "comfortable" | "compact") => {
      const specs: DataColumn<never>[] = columns.map((column, index) => ({
        id: `${index}`,
        ...(typeof column === "string" ? { header: column } : column),
        cell: () => null,
      }));
      return render(
        <DataTable
          label="Things, loading"
          columns={specs}
          data={[]}
          getRowId={() => ""}
          loading
          density={density}
        />,
      ).container;
    };
    const parts = (root: HTMLElement) => ({
      table: root.querySelector("table")?.outerHTML,
      list: root.querySelector("ul")?.outerHTML,
      card: root.querySelector("table")?.closest("[data-staff-sticky-header]")?.parentElement
        ?.className,
    });

    it("with the toolbar frame the table gives its toolbar", () => {
      const reference = render(
        <DataTable
          label="Things, loading"
          columns={[{ id: "a", header: "A", cell: () => null }]}
          data={[]}
          getRowId={() => ""}
          loading
          toolbar={<div />}
        />,
      ).container;
      const drawn = render(<ListPageSkeleton title="Things" columns={["A"]} />).container;
      const frame = (root: HTMLElement) =>
        root.querySelector("[data-staff-sticky-toolbar]")?.className;
      expect(frame(drawn)).toBe(frame(reference));
      expect(frame(drawn)).toContain("md:sticky");
    });

    it.each(["comfortable", "compact"] as const)("at %s density", (density) => {
      const drawn = render(
        <ListPageSkeleton title="Things" columns={columns} density={density} toolbar={false} />,
      ).container;
      expect(parts(drawn)).toEqual(parts(real(density)));
    });
  });

  it("draws what the kit's client ListPageSkeleton draws, with and without a toolbar and summary", () => {
    for (const props of [
      {},
      { toolbar: false },
      { views: false },
      { metrics: 3, action: true },
      { footnote: "Quoted above 80 cm." },
      { footnote: true, density: "compact" as const },
    ]) {
      const columns = ["A", { header: "B", width: "120px", numeric: true }];
      const mine = render(
        <ListPageSkeleton title="T" description="D" columns={columns} {...props} />,
      );
      const kit = render(
        <ClientListPageSkeleton title="T" description="D" columns={columns} {...props} />,
      );
      // Two differences on purpose, both matching the real list a pixel or a row better than the
      // kit's older client skeleton: its views row is 41px tall (the tabs and the line under them),
      // and on a phone its search takes a row of its own with the buttons wrapping under it.
      const normal = (html: string) =>
        html
          .replace("h-[41px]", "h-10")
          .replace(
            "flex flex-wrap items-center gap-2 px-3 py-2.5 md:flex-nowrap",
            "flex items-center gap-2 px-3 py-2.5",
          )
          .replace(
            "w-full rounded-staff-sm md:w-auto md:min-w-0 md:flex-1",
            "min-w-0 flex-1 rounded-staff-sm",
          );
      expect(normal(mine.container.innerHTML), JSON.stringify(props)).toBe(
        normal(kit.container.innerHTML),
      );
    }
  });

  it("NeutralPageSkeleton draws what the kit's client one draws", () => {
    expect(render(<NeutralPageSkeleton />).container.innerHTML).toBe(
      render(<ClientNeutralPageSkeleton />).container.innerHTML,
    );
  });

  it("NeutralPageSkeleton has no heading and no title text", () => {
    render(<NeutralPageSkeleton />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(document.body.textContent).not.toContain("Loading…");
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
  });
});
