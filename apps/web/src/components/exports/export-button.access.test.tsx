import { ViewerCapabilitiesProvider } from "@/lib/auth/capabilities";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportButton } from "./export-button";

vi.mock("./export-jobs-provider", () => ({ useExportJobs: () => ({ startExport: vi.fn() }) }));
vi.mock("./export-confirm-sheet", () => ({ ExportConfirmSheet: () => null }));
vi.mock("@/lib/exports/export-api", () => ({ previewExport: vi.fn() }));

function renderFor(staffRoles: string[], entityType: "clients" | "lots" | "payouts") {
  return render(
    <ViewerCapabilitiesProvider user={{ role: "staff", staffRoles, name: "Staff" } as never}>
      <ExportButton entityType={entityType} />
    </ViewerCapabilitiesProvider>,
  );
}

describe("ExportButton access", () => {
  it("shows the button to someone who may read the list it exports", () => {
    renderFor(["administrator"], "clients");
    expect(screen.getByRole("button", { name: /export/i })).toBeTruthy();
  });

  it("shows no button when the export would be refused", () => {
    renderFor(["cataloguer"], "clients");
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
  });

  it("follows each export's own rule", () => {
    const { unmount } = renderFor(["cataloguer"], "lots");
    expect(screen.getByRole("button", { name: /export/i })).toBeTruthy();
    unmount();
    renderFor(["cataloguer"], "payouts");
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
  });
});
