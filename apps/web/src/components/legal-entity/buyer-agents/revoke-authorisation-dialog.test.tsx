import { RevokeAuthorisationDialog } from "@/components/legal-entity/buyer-agents/revoke-authorisation-dialog";
import { revokeBuyerAgentAuthorisationAction } from "@/lib/legal-entity/buyer-agent-authorisation.actions";
import type { BuyerAgentAuthorisationView } from "@auction/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/legal-entity/buyer-agent-authorisation.actions", () => ({
  revokeBuyerAgentAuthorisationAction: vi.fn(),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const authorisation = { id: "auth-1", userName: "Sam Agent" } as BuyerAgentAuthorisationView;

function renderDialog(onClose = vi.fn()) {
  render(
    <RevokeAuthorisationDialog
      legalEntityId="le-1"
      entityName="Harbour Ltd"
      authorisation={authorisation}
      onClose={onClose}
    />,
  );
  return { onClose };
}

describe("RevokeAuthorisationDialog", () => {
  beforeEach(() => vi.mocked(revokeBuyerAgentAuthorisationAction).mockReset());

  it("is a dialog with one labelled reason field", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "Revoke this authorisation?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Reason")).toHaveAccessibleDescription(
      "Kept with the authorisation in your organisation's activity.",
    );
  });

  it("asks for a reason inline only, without a summary", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Revoke authorisation" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Give a short reason.");
    expect(screen.queryByText("There is a problem")).toBeNull();
    expect(screen.getByLabelText("Reason")).toHaveAttribute("aria-invalid", "true");
    expect(revokeBuyerAgentAuthorisationAction).not.toHaveBeenCalled();
  });

  it("revokes with the reason and closes", async () => {
    vi.mocked(revokeBuyerAgentAuthorisationAction).mockResolvedValue({ ok: true, authorisation });
    const { onClose } = renderDialog();
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "No longer buying" } });
    fireEvent.click(screen.getByRole("button", { name: "Revoke authorisation" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(revokeBuyerAgentAuthorisationAction).toHaveBeenCalledWith(
      "le-1",
      "auth-1",
      "No longer buying",
    );
  });

  it("closes from Keep it", () => {
    const { onClose } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(onClose).toHaveBeenCalled();
  });
});
