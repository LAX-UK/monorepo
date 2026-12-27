import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportSheet, type ExportSheetProps } from "./export-sheet.js";
import type { PresetOption } from "./preset-cards.js";

type Format = "csv" | "xlsx";
const formats: PresetOption<Format>[] = [
  { value: "csv", label: "CSV", description: "Opens anywhere" },
  { value: "xlsx", label: "Excel", description: "For spreadsheets" },
];

function setup(props: Partial<ExportSheetProps<Format>> = {}) {
  const onExport = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ExportSheet<Format>
      open
      onOpenChange={onOpenChange}
      subject="sold works"
      viewCount={23}
      formats={formats}
      defaultFormat="csv"
      onExport={onExport}
      {...props}
    />,
  );
  return { onExport, onOpenChange };
}

const exportButton = () => screen.getByRole("button", { name: "Export" });

describe("ExportSheet", () => {
  it("is a dialog titled with what is exported", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Export sold works" })).toBeInTheDocument();
  });

  it("renders nothing while closed", () => {
    setup({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers this view, with its count, and everything, choosing the view first", () => {
    setup();
    expect(screen.getByRole("radio", { name: "This view (23)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Everything" })).not.toBeChecked();
  });

  it("offers the formats as preset cards, with the default chosen", () => {
    setup({ defaultFormat: "xlsx" });
    const group = screen.getByRole("radiogroup", { name: "Format" });
    expect(within(group).getByRole("radio", { name: "Excel" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(within(group).getByRole("radio", { name: "CSV" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("exports the view in the default format, then closes", async () => {
    const { onExport, onOpenChange } = setup();
    fireEvent.click(exportButton());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onExport).toHaveBeenCalledWith({ scope: "view", format: "csv" });
  });

  it("exports what was chosen", async () => {
    const { onExport } = setup();
    fireEvent.click(screen.getByRole("radio", { name: "Everything" }));
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Format" })).getByRole("radio", {
        name: "Excel",
      }),
    );
    fireEvent.click(exportButton());
    await waitFor(() => expect(onExport).toHaveBeenCalled());
    expect(onExport).toHaveBeenCalledWith({ scope: "all", format: "xlsx" });
  });

  it("closes only once an async export resolves, and stays busy meanwhile", async () => {
    let finish: () => void = () => {};
    const onExport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { onOpenChange } = setup({ onExport });
    fireEvent.click(exportButton());
    await waitFor(() => expect(exportButton()).toHaveAttribute("aria-busy", "true"));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    finish();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    await waitFor(() => expect(exportButton()).not.toHaveAttribute("aria-busy"));
  });

  it("stays open and recovers when the export fails", async () => {
    const onExport = vi.fn().mockRejectedValue(new Error("nope"));
    const { onOpenChange } = setup({ onExport });
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    fireEvent.click(exportButton());
    await waitFor(() => expect(onExport).toHaveBeenCalled());
    await waitFor(() => expect(exportButton()).not.toHaveAttribute("aria-busy"));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    process.off("unhandledRejection", unhandled);
  });

  it("closes from Cancel without exporting", () => {
    const { onExport, onOpenChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onExport).not.toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    const { onOpenChange } = setup();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the note under the choices", () => {
    setup({ note: "Large exports are prepared in the background" });
    expect(screen.getByText("Large exports are prepared in the background")).toBeInTheDocument();
  });

  describe("period", () => {
    const period = { from: "2026-01-01", to: "2026-03-31" };

    it("is not offered unless asked for", () => {
      setup();
      expect(screen.queryByLabelText("From")).toBeNull();
    });

    it("starts with the given dates and sends them", async () => {
      const { onExport } = setup({ period });
      expect(screen.getByLabelText("From")).toHaveValue("2026-01-01");
      expect(screen.getByLabelText("To")).toHaveValue("2026-03-31");
      fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-02-01" } });
      fireEvent.click(exportButton());
      await waitFor(() => expect(onExport).toHaveBeenCalled());
      expect(onExport).toHaveBeenCalledWith({
        scope: "view",
        format: "csv",
        from: "2026-02-01",
        to: "2026-03-31",
      });
    });

    it("blocks the export when the start is after the end, and says why", () => {
      const { onExport } = setup({ period });
      fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-01" } });
      expect(screen.getByText("Choose a date after the start")).toBeInTheDocument();
      expect(exportButton()).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(exportButton());
      expect(onExport).not.toHaveBeenCalled();
    });

    it("allows the export again once the dates are in order", () => {
      setup({ period });
      fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-01" } });
      fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-06-01" } });
      expect(screen.queryByText("Choose a date after the start")).toBeNull();
      expect(exportButton()).not.toHaveAttribute("aria-disabled");
    });
  });
});
