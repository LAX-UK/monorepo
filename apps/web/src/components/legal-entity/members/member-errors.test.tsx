import type { InvitationRowView, MemberRowView } from "@/lib/legal-entity/member-row.vm";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemberRow } from "./member-row";
import { PendingInvitations } from "./pending-invitations";

vi.mock("@/lib/legal-entity/member-management.actions", () => ({
  inviteMemberAction: vi.fn(async () => ({ ok: false, error: "Could not send the invitation." })),
  restoreInvitationAction: vi.fn(),
  withdrawInvitationAction: vi.fn(),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), action: vi.fn() },
}));

const member: MemberRowView = {
  id: "m1",
  name: "Adam Agent",
  email: "adam@example.com",
  initials: "AA",
  isYou: false,
  role: "viewer",
  roleLabel: "Viewer",
  twoStep: null,
  lastActive: null,
  roleOptions: null,
  transfer: null,
  canRemove: false,
  leave: null,
  activityHref: null,
};

describe("MemberRow error", () => {
  it("announces a failure in a danger notice", () => {
    render(
      <MemberRow
        row={member}
        shownRole="Member"
        error="The role could not be changed."
        organisationName="Northbank"
        onChangeRole={vi.fn()}
        onTransfer={vi.fn()}
        onRemove={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("data-tone", "danger");
    expect(alert.textContent).toContain("The role could not be changed.");
  });

  it("shows nothing when there is no error", () => {
    render(
      <MemberRow
        row={member}
        shownRole="Member"
        error={null}
        organisationName="Northbank"
        onChangeRole={vi.fn()}
        onTransfer={vi.fn()}
        onRemove={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("PendingInvitations error", () => {
  it("announces a failed resend in a danger notice on that row", async () => {
    const row: InvitationRowView = {
      id: "i1",
      email: "new@example.com",
      role: "viewer",
      roleLabel: "Viewer",
      detail: ["Member · Sent 1 Nov 2026", "Expires 8 Nov 2026"],
      expired: false,
      canManage: true,
    };
    render(<PendingInvitations legalEntityId="le1" rows={[row]} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Resend" })[0] as HTMLElement);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert")).toHaveAttribute("data-tone", "danger");
    expect(screen.getByRole("alert").textContent).toContain("Could not send the invitation.");
  });
});
