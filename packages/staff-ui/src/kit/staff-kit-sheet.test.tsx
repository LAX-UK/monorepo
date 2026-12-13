import { render, screen } from "@testing-library/react";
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
  "Shell pieces",
  "Pickers",
  "File dropzone",
  "Form section, actions and danger zone",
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

  it("shows the loading, empty, error and disabled states where a component has them", () => {
    renderSheet();
    const list = screen.getByRole("region", { name: "ListPage" });
    for (const state of ["Loading", "Empty", "Error", "Read only", "No access"]) {
      expect(list).toHaveTextContent(state);
    }
    expect(screen.getByRole("region", { name: "Pickers" })).toHaveTextContent("Disabled");
    expect(screen.getByRole("region", { name: "File dropzone" })).toHaveTextContent("Disabled");
  });
});
