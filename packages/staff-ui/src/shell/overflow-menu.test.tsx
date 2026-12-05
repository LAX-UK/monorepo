import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@auction/ui/components/dropdown-menu", async () =>
  import("../test/radix-stubs.js").then((m) => m.dropdownMenu),
);

const { StaffAccessProvider } = await import("../access/staff-access.js");
const { OverflowMenu } = await import("./overflow-menu.js");

const NOTE = "Bidding is open on ATG. Close the ATG auction first.";

const actions = [
  { id: "lots", label: "Open lots" },
  { id: "edit", label: "Edit sale" },
  { id: "publish", label: "Publish sale", disabledNote: NOTE },
  { id: "cancel", label: "Cancel sale…", tone: "danger" as const, disabledNote: NOTE },
  { id: "delete", label: "Delete sale…", tone: "danger" as const, disabledNote: NOTE },
];

function open() {
  fireEvent.click(screen.getByRole("button", { name: "Actions for sale" }));
}

describe("OverflowMenu disabled note", () => {
  it("prints the note once and describes every disabled item with it", () => {
    render(<OverflowMenu label="Actions for sale" actions={actions} />);
    open();
    expect(screen.getAllByText(NOTE)).toHaveLength(1);
    const noteId = screen.getByText(NOTE).id;
    expect(noteId).not.toBe("");
    for (const name of ["Publish sale", "Cancel sale…", "Delete sale…"]) {
      const item = screen.getByRole("menuitem", { name });
      expect(item).toHaveAttribute("aria-describedby", noteId);
      expect(item).toHaveAttribute("aria-disabled", "true");
    }
    expect(screen.getByRole("menuitem", { name: "Edit sale" })).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("keeps the noted actions together at the end, whatever their tone", () => {
    render(<OverflowMenu label="Actions for sale" actions={actions} />);
    open();
    const labels = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(labels).toEqual([
      "Open lots",
      "Edit sale",
      "Publish sale",
      "Cancel sale…",
      "Delete sale…",
    ]);
  });

  it("leaves the note out when nobody may take any action in its group", () => {
    const readOnly = { can: (permission: unknown) => permission === "admin.read" };
    render(
      <StaffAccessProvider access={readOnly as never}>
        <OverflowMenu
          label="Actions for sale"
          actions={[
            { id: "lots", label: "Open lots" },
            ...actions
              .filter((action) => action.disabledNote)
              .map((action) => ({ ...action, requires: "auction.manage" })),
          ]}
        />
      </StaffAccessProvider>,
    );
    open();
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Publish sale" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Open lots" })).toBeInTheDocument();
  });

  it("shows nothing when every action needs a permission the person lacks", () => {
    const readOnly = { can: () => false };
    render(
      <StaffAccessProvider access={readOnly}>
        <OverflowMenu
          label="Actions for sale"
          actions={[{ id: "publish", label: "Publish sale", disabledNote: NOTE, requires: "x" }]}
        />
      </StaffAccessProvider>,
    );
    expect(screen.queryByRole("button", { name: "Actions for sale" })).toBeNull();
  });

  it("draws an end icon after the label and a leading one before it", () => {
    const Icon = () => <svg data-testid="icon" aria-hidden />;
    render(
      <OverflowMenu
        label="Actions for sale"
        actions={[
          { id: "a", label: "Open site", icon: Icon, iconEnd: true },
          { id: "b", label: "Pin", icon: Icon },
        ]}
      />,
    );
    open();
    const [end, lead] = screen.getAllByRole("menuitem");
    expect(end?.lastElementChild).toBe(end?.querySelector("svg"));
    expect(lead?.firstElementChild).toBe(lead?.querySelector("svg"));
  });

  it("starts a new group with a separator, but never before the first item", () => {
    const { rerender } = render(
      <OverflowMenu
        label="Actions for sale"
        actions={[
          { id: "a", label: "Open lots" },
          { id: "b", label: "Edit sale", separatorBefore: true },
        ]}
      />,
    );
    open();
    expect(document.querySelectorAll("hr, [role=separator]")).toHaveLength(1);
    rerender(
      <OverflowMenu
        label="Actions for sale"
        actions={[{ id: "b", label: "Edit sale", separatorBefore: true }]}
      />,
    );
    expect(document.querySelectorAll("hr, [role=separator]")).toHaveLength(0);
  });
});
