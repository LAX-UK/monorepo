import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/ui/components/dropdown-menu", async () =>
  import("../test/radix-stubs.js").then((m) => m.dropdownMenu),
);

const { CsvExportMenu, csvExportChoices } = await import("./csv-export-menu.js");

describe("csvExportChoices", () => {
  it("offers the whole list once when nothing narrows it", () => {
    expect(csvExportChoices({ noun: "lots", shown: 12, total: 12 })).toEqual([
      { scope: "shown", label: "All 12 lots, as CSV", disabled: false },
    ]);
  });

  it("offers the rows shown, then the whole list, with counts", () => {
    expect(csvExportChoices({ noun: "lots", shown: 3, total: 1204 }).map((c) => c.label)).toEqual([
      "The 3 shown, as CSV",
      "All 1,204 lots, as CSV",
    ]);
  });

  it("follows the current filters across pages when the list pages on the server", () => {
    const choices = csvExportChoices({ noun: "orders", shown: 50, total: 900, matching: 312 });
    expect(choices).toEqual([
      { scope: "filtered", label: "The 312 matching the filters, as CSV", disabled: false },
      { scope: "all", label: "All 900 orders, as CSV" },
    ]);
  });

  it("exports everything when the filters match the whole list", () => {
    expect(csvExportChoices({ noun: "orders", shown: 50, total: 900, matching: 900 })).toEqual([
      { scope: "all", label: "All 900 orders, as CSV" },
    ]);
  });

  it("cannot export the filtered rows when they match nothing", () => {
    const [first] = csvExportChoices({ noun: "orders", shown: 0, total: 900, matching: 0 });
    expect(first).toMatchObject({ scope: "filtered", disabled: true });
  });
});

describe("CsvExportMenu", () => {
  it("exports the current filters, not the page on screen", () => {
    const onExport = vi.fn();
    render(
      <CsvExportMenu noun="orders" shown={50} total={900} matching={312} onExport={onExport} />,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "The 312 matching the filters, as CSV" }));
    expect(onExport).toHaveBeenCalledWith("filtered");
    fireEvent.click(screen.getByRole("menuitem", { name: "All 900 orders, as CSV" }));
    expect(onExport).toHaveBeenLastCalledWith("all");
  });

  it("shows it is busy while an export is prepared", () => {
    render(<CsvExportMenu noun="lots" shown={3} total={3} onExport={vi.fn()} exporting />);
    expect(screen.getByRole("button", { name: /Export/ })).toHaveAttribute("data-loading");
  });

  it("is left out when there is nothing to export", () => {
    render(<CsvExportMenu noun="lots" shown={0} total={0} onExport={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Export/ })).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <CsvExportMenu noun="orders" shown={50} total={900} matching={312} onExport={vi.fn()} />,
    );
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
