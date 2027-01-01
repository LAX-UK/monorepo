import { AcceptStaffInvitationButton } from "@/components/invitations/accept-staff-invitation-button";
import { pinClock } from "@/test/pin-clock";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
const accept = vi.hoisted(() => vi.fn());
vi.mock("@/lib/invitations/staff-invitation.actions", () => ({
  acceptStaffInvitationAction: accept,
}));

pinClock("2026-12-15T12:00:00Z");

describe("AcceptStaffInvitationButton", () => {
  beforeEach(() => {
    replace.mockReset();
    accept.mockReset();
  });

  it("accepts with the token and goes to the welcome path", async () => {
    accept.mockResolvedValue({ ok: true, welcomePath: "/admin/welcome" });
    render(<AcceptStaffInvitationButton token="tok-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Accept access" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/welcome"));
    expect(accept).toHaveBeenCalledWith("tok-1");
  });

  it("shows the failure in an announced notice and lets the person try again", async () => {
    accept.mockResolvedValue({ ok: false, error: "This invitation has expired." });
    render(<AcceptStaffInvitationButton token="tok-2" />);
    fireEvent.click(screen.getByRole("button", { name: "Accept access" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This invitation has expired.");
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Accept access" })).toBeEnabled();
  });
});
