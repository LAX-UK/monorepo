import { AuthoriseBuyerAgentDialog } from "@/components/legal-entity/buyer-agents/authorise-buyer-agent-dialog";
import { authoriseBuyerAgentAction } from "@/lib/legal-entity/buyer-agent-authorisation.actions";
import type { AuthorisableBuyerAgent, AuthorisableSale } from "@auction/types";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/legal-entity/buyer-agent-authorisation.actions", () => ({
  authoriseBuyerAgentAction: vi.fn(),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const agent = { userId: "user-1", name: "Sam Agent" } as AuthorisableBuyerAgent;
const sales = [
  { id: "sale-1", title: "Autumn Sale", startTime: "2026-12-10T10:00:00Z" },
] as AuthorisableSale[];

function renderDialog() {
  const onOpenChange = vi.fn();
  render(
    <AuthoriseBuyerAgentDialog
      legalEntityId="le-1"
      entityName="Harbour Ltd"
      agent={agent}
      sales={sales}
      open
      onOpenChange={onOpenChange}
    />,
  );
  return { onOpenChange };
}

describe("AuthoriseBuyerAgentDialog", () => {
  beforeEach(() => vi.mocked(authoriseBuyerAgentAction).mockReset());

  it("is a kit dialog titled for the agent", () => {
    renderDialog();
    expect(screen.getByRole("dialog", { name: "Authorise Sam Agent" })).toBeInTheDocument();
  });

  it("labels the limits as optional £ fields, each described by its hint", () => {
    renderDialog();
    const limit = screen.getByLabelText(/^Bid limit/);
    expect(limit).toHaveAttribute("inputmode", "decimal");
    expect(limit).toHaveAccessibleDescription(/The most they can bid on a lot/);
    expect(limit.parentElement?.textContent).toContain("£");
    expect(screen.getByLabelText(/^Total limit/)).toBeInTheDocument();
    expect(screen.getAllByText("Optional").length).toBeGreaterThanOrEqual(4);
  });

  it("lists a problem in the summary and under its field, in the same words", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText(/^Bid limit/), { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));
    const summary = (await screen.findByText("There is a problem")).closest(
      "[role=alert]",
    ) as HTMLElement;
    const link = within(summary).getByRole("link");
    const message = link.textContent ?? "";
    expect(message).not.toBe("");
    expect(screen.getAllByText(message)).toHaveLength(2);
    expect(screen.getByLabelText(/^Bid limit/)).toHaveAttribute("aria-invalid", "true");
    expect(authoriseBuyerAgentAction).not.toHaveBeenCalled();
  });

  it("shows a refused request in a danger notice", async () => {
    vi.mocked(authoriseBuyerAgentAction).mockResolvedValue({ ok: false, error: "Not allowed" });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Authorise" }));
    const notice = await screen.findByText("Not allowed");
    await waitFor(() => expect(notice.closest("[data-tone='danger']")).not.toBeNull());
  });
});
