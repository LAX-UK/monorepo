import { ViewerCapabilitiesProvider } from "@/lib/auth/capabilities";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportButton } from "./export-button";

vi.mock("./export-jobs-provider", () => ({ useExportJobs: () => ({ startExport: vi.fn() }) }));
vi.mock("./export-confirm-sheet", () => ({
  ExportConfirmSheet: ({ open }: { open: boolean }) => (open ? <p>confirm open</p> : null),
}));
vi.mock("@/lib/exports/export-api", () => ({
  previewExport: vi.fn(() => new Promise(() => {})),
  ExportApiError: class extends Error {},
}));

function renderButton(props: { disabled?: boolean; disabledReason?: string } = {}) {
  return render(
    <ViewerCapabilitiesProvider
      user={{ role: "staff", staffRoles: ["administrator"], name: "Staff" } as never}
    >
      <ExportButton entityType="clients" {...props} />
    </ViewerCapabilitiesProvider>,
  );
}

describe("ExportButton menu", () => {
  it("offers CSV from a menu, then asks to confirm", async () => {
    renderButton();
    const trigger = screen.getByRole("button", { name: /export/i });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV (.csv)" }));
    expect(screen.getByText("confirm open")).toBeTruthy();
  });

  it("stays shut and says why when it is off for a reason", () => {
    renderButton({ disabled: true, disabledReason: "Pick a filter first" });
    const button = screen.getByRole("button", { name: /export/i });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("does not open a menu when it is off", () => {
    renderButton({ disabled: true });
    const button = screen.getByRole("button", { name: /export/i });
    expect(button).toBeDisabled();
    fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
