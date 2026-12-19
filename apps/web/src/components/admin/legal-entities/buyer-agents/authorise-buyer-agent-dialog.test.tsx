import { AuthoriseBuyerAgentDialog } from "@/components/admin/legal-entities/buyer-agents/authorise-buyer-agent-dialog";
import { adminAuthoriseBuyerAgentAction } from "@/lib/admin/legal-entities/buyer-agent-authorisation.actions";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin/legal-entities/buyer-agent-authorisation.actions", () => ({
  adminAuthoriseBuyerAgentAction: vi.fn(),
}));
vi.mock("@/lib/auth/step-up/staff-step-up.client", () => ({
  useAdminStepUp: () => ({ handle: () => false, dialog: null }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const agents = [{ userId: "user-1", name: "Sam Agent", email: "sam@example.test" }];

function open() {
  render(
    <AuthoriseBuyerAgentDialog
      legalEntityId="le-1"
      entityName="Harbour Ltd"
      buyerAgents={agents as never}
      sales={[]}
      open
      onOpenChange={vi.fn()}
    />,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("AuthoriseBuyerAgentDialog bid limit", () => {
  it.each([
    ["5,000", "5000.00"],
    ["£12,345.5", "12345.50"],
    ["0.07", "0.07"],
  ])("sends %s as the exact decimal %s", async (typed, wire) => {
    vi.mocked(adminAuthoriseBuyerAgentAction).mockResolvedValue({
      ok: true,
      authorisation: { userName: "Sam Agent" },
    } as never);
    open();

    const limit = screen.getByLabelText(/^Bid limit/);
    fireEvent.change(limit, { target: { value: typed } });
    fireEvent.blur(limit);
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));

    await waitFor(() => expect(adminAuthoriseBuyerAgentAction).toHaveBeenCalled());
    expect(vi.mocked(adminAuthoriseBuyerAgentAction).mock.calls[0]?.[1]).toMatchObject({
      limit: wire,
    });
  });

  it("sends an empty limit when the field is cleared", async () => {
    vi.mocked(adminAuthoriseBuyerAgentAction).mockResolvedValue({
      ok: true,
      authorisation: { userName: "Sam Agent" },
    } as never);
    open();
    const limit = screen.getByLabelText(/^Bid limit/);
    fireEvent.change(limit, { target: { value: "10" } });
    fireEvent.change(limit, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));

    await waitFor(() => expect(adminAuthoriseBuyerAgentAction).toHaveBeenCalled());
    expect(vi.mocked(adminAuthoriseBuyerAgentAction).mock.calls[0]?.[1]).toMatchObject({
      limit: "",
    });
  });

  it.each(["5k", "12.345", "1.2.3", "£ 5,00", "99999999999999999999", "abc"])(
    "refuses %s with an error and never calls the action",
    async (typed) => {
      open();
      const limit = screen.getByLabelText(/^Bid limit/);
      fireEvent.change(limit, { target: { value: typed } });
      fireEvent.click(screen.getByRole("button", { name: "Authorise" }));

      expect((await screen.findAllByText(/Enter an amount in pounds/)).length).toBeGreaterThan(0);
      expect(adminAuthoriseBuyerAgentAction).not.toHaveBeenCalled();
    },
  );

  it("sends again once an unreadable limit is corrected", async () => {
    vi.mocked(adminAuthoriseBuyerAgentAction).mockResolvedValue({
      ok: true,
      authorisation: { userName: "Sam Agent" },
    } as never);
    open();
    const limit = screen.getByLabelText(/^Bid limit/);
    fireEvent.change(limit, { target: { value: "5k" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));
    await screen.findAllByText(/Enter an amount in pounds/);
    fireEvent.change(limit, { target: { value: "5,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));

    await waitFor(() => expect(adminAuthoriseBuyerAgentAction).toHaveBeenCalledTimes(1));
    expect(vi.mocked(adminAuthoriseBuyerAgentAction).mock.calls[0]?.[1]).toMatchObject({
      limit: "5000.00",
    });
  });
});
