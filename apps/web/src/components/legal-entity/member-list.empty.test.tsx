import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemberList } from "./member-list";

vi.mock("@/lib/legal-entity/member-management.actions", () => ({
  updateMemberRoleAction: vi.fn(),
}));
vi.mock("@/components/organisation-team/leave-organisation-dialog", () => ({
  LeaveOrganisationDialog: () => null,
}));

describe("MemberList with no members", () => {
  it("shows an empty state with the invite action instead of a blank list", () => {
    render(
      <MemberList
        legalEntityId="le-1"
        organisationName="Sample Gallery"
        rows={[]}
        inviteAction={<button type="button">Invite members</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "No members yet" })).toBeInTheDocument();
    expect(
      screen.getByText(/Invite colleagues so they can bid, pay or sell for Sample Gallery/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invite members" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("leaves out the action when the viewer cannot invite", () => {
    render(<MemberList legalEntityId="le-1" organisationName="Sample Gallery" rows={[]} />);
    expect(screen.getByRole("heading", { name: "No members yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
