import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { StaffTooltipProvider } from "../primitives/menu.js";
import { StaffKitSheet } from "./staff-kit-sheet.js";

const SECTIONS = [
  "ListPage",
  "DataTable",
  "Views menu and filter sheet",
  "DetailPage",
  "DetailPanel",
  "KeyValueList",
  "StatGrid",
  "Timeline",
  "AttentionList",
  "StaffKpiTile",
  "ChartCard and TrendChart",
  "SaleColumns and ColumnChart",
  "BarList",
  "StageBars",
  "LiveSaleBanner",
  "AgendaTimeline",
  "ProgressListRow",
  "Shell pieces",
  "Pickers",
  "File dropzone",
  "Form section, actions and danger zone",
  "ConfirmActionDialog",
  "CopyButton",
];

// The staff shell provides the tooltips; the sheet is always drawn inside it.
const renderSheet = () =>
  render(
    <StaffTooltipProvider>
      <StaffKitSheet />
    </StaffTooltipProvider>,
  );

describe("StaffKitSheet", () => {
  it("shows every staff component under its own heading", () => {
    renderSheet();
    for (const name of SECTIONS) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
  });

  it("shows real states: disabled controls, error and no-access copy, and busy regions", () => {
    renderSheet();
    const pickers = screen.getByRole("region", { name: "Pickers" });
    const disabled = within(pickers)
      .getAllByRole("combobox")
      .filter((box) => box.hasAttribute("disabled"));
    expect(disabled.length).toBeGreaterThan(0);
    expect(within(pickers).getAllByRole("combobox")[2]).toHaveAttribute("aria-invalid", "true");

    const list = screen.getByRole("region", { name: "ListPage" });
    expect(within(list).getByText("The invoices did not load.")).toBeInTheDocument();
    expect(within(list).getByText(/Finance/, { selector: "*" })).toBeInTheDocument();
    expect(list.querySelector("[aria-busy='true']")).not.toBeNull();

    const detail = screen.getByRole("region", { name: "DetailPage" });
    expect(within(detail).getByText("The invoice did not load.")).toBeInTheDocument();
    expect(detail.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(
      screen.getByRole("region", { name: "File dropzone" }).querySelector("input[disabled]"),
    ).not.toBeNull();
  });

  // Axe walks every section of the sheet; on a busy CI runner that takes longer than the 5 s default.
  it("has no axe violations", { timeout: 20_000 }, async () => {
    const axe = (await import("axe-core")).default;
    const { container } = renderSheet();
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // The shell section shows the sidebar nav twice (expanded, collapsed) on purpose.
      rules: { "color-contrast": { enabled: false }, "landmark-unique": { enabled: false } },
    });
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });

  it("leaves out the sheet's own title when the host page has one", () => {
    const { rerender } = renderSheet();
    expect(screen.getByRole("heading", { level: 1, name: "Staff kit" })).toBeInTheDocument();
    rerender(
      <StaffTooltipProvider>
        <StaffKitSheet withHeader={false} />
      </StaffTooltipProvider>,
    );
    expect(screen.queryByRole("heading", { level: 1, name: "Staff kit" })).toBeNull();
  });

  // It opens a dozen menus and dialogs one after another; with the sheet's sections it runs close to the 5 s default.
  it("opens each closed-trigger demo and shows its own copy", { timeout: 20_000 }, async () => {
    renderSheet();
    const demo = (label: string) => {
      const row = screen.getByText(label).parentElement as HTMLElement;
      expect(label).toMatch(/\(open to see\)/);
      return row;
    };
    const open = async (label: string, trigger: RegExp | string) => {
      const row = demo(label);
      const button = within(row).getByRole(trigger === "combobox" ? "combobox" : "button", {
        ...(trigger === "combobox" ? {} : { name: trigger }),
      });
      await userEvent.click(button);
      return row;
    };

    await open("Searching the server (open to see)", "combobox");
    expect(await screen.findByText("Searching…")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await open("Search failed (open to see)", "combobox");
    expect(await screen.findByText("Clients could not be searched.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    const views: [string, string][] = [
      ["Views menu, loading (open to see)", "Loading your views"],
      ["Views menu, none saved (open to see)", "Nothing saved yet."],
      ["Views menu, error (open to see)", "Your views did not load."],
    ];
    for (const [label, copy] of views) {
      await open(label, /Views/);
      expect(await screen.findByText(new RegExp(copy))).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
    }
    await open("Views menu, team only (open to see)", /Views/);
    expect(await screen.findByText("Team views")).toBeInTheDocument();
    expect(screen.queryByText("My views")).toBeNull();
    await userEvent.keyboard("{Escape}");

    await open("Filter sheet, filters on (open to see)", /Filter/);
    expect(await screen.findByRole("button", { name: /Reset all/ })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.keyboard("{Escape}");
    await open("Filter sheet, none on (open to see)", /Filter/);
    expect(await screen.findByRole("button", { name: /Reset all/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.keyboard("{Escape}");

    await open("Full (open to see)", "Open panel");
    const full = within(await screen.findByRole("dialog"));
    expect(full.getByText("Issued")).toBeInTheDocument();
    expect(full.getByRole("button", { name: "Send reminder" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await open("Title only (open to see)", "Open minimal panel");
    const minimal = within(await screen.findByRole("dialog"));
    expect(minimal.getByText("The record's sections go here.")).toBeInTheDocument();
    expect(minimal.queryByRole("button", { name: "Send reminder" })).toBeNull();
    expect(minimal.queryByText("Issued")).toBeNull();
  });

  it("draws the sidebar nav and product switcher", () => {
    renderSheet();
    const shell = screen.getByRole("region", { name: "Shell pieces" });
    const [expanded, collapsed] = within(shell).getAllByRole("navigation", { name: "Main" }) as [
      HTMLElement,
      HTMLElement,
    ];
    expect(within(expanded).getByRole("link", { name: /Invoices/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(expanded).getByText("3")).toBeInTheDocument();
    expect(within(collapsed).getByRole("link", { name: "Invoices" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(shell).getByRole("button", { name: "lax admin. Switch staff tool" }),
    ).toBeInTheDocument();
    expect(
      within(shell).getByRole("button", { name: "Bid admin. Switch staff tool" }),
    ).toBeInTheDocument();
  });
});
