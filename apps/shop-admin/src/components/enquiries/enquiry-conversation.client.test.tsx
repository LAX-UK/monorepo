// @vitest-environment jsdom
import type { AdminEnquiryDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateEnquiry = vi.fn();
const addEnquiryNote = vi.fn();
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() });

vi.mock("@/server/application/admin-enquiry-actions.server", () => ({
  updateEnquiry,
  addEnquiryNote,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/enquiries/artwork/e-1",
}));
vi.mock("sonner", () => ({ toast, Toaster: () => null }));
vi.mock("@auction/ui/components/popover", async () =>
  (await import("@/test/radix-stubs")).popoverStub(),
);
vi.mock("@auction/ui/components/tooltip", async () =>
  (await import("@/test/radix-stubs")).tooltipStub(),
);
vi.mock("@auction/ui/components/dropdown-menu", async () =>
  (await import("@/test/radix-stubs")).dropdownMenuStub(),
);

(await import("@/test/radix-stubs")).installLayoutStubs();
const { EnquiryConversation } = await import("./enquiry-conversation.client");

const detail = {
  kind: "contact",
  id: "00000000-0000-4000-8000-000000000001",
  version: "1",
  status: "new",
  topic: "general",
  assignee: null,
  sender: { type: "guest", name: "Ada Lovelace", email: "ada@example.test", phone: null },
  artwork: null,
  message: "Do you frame prints?",
  notes: [],
  createdAt: "2026-10-01T10:00:00.000Z",
  closedAt: null,
} as unknown as AdminEnquiryDetail;

function renderConversation() {
  render(
    <EnquiryConversation
      detail={detail}
      assignees={[]}
      currentSubject="staff-1"
      canWrite
      contextLinks={[]}
    />,
  );
}

const refused = { ok: false, kind: "failed", message: "The inbox is read-only right now." };

describe("EnquiryConversation", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps a failed assignment on the page as a notice, not a toast (STF-65)", async () => {
    updateEnquiry.mockResolvedValue(refused);
    renderConversation();
    fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));

    const notice = await screen.findByRole("alert", { name: "Could not assign" });
    expect(notice).toHaveTextContent("The inbox is read-only right now.");
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(within(notice).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert", { name: "Could not assign" })).toBeNull();
  });

  it("keeps a refused close in the close dialog (STF-65)", async () => {
    updateEnquiry.mockResolvedValue(refused);
    renderConversation();
    fireEvent.click(screen.getByRole("button", { name: "Close enquiry" }));
    const dialog = await screen.findByRole("dialog", { name: /Close the enquiry/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close enquiry" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The inbox is read-only right now.",
    );
    expect(screen.getByRole("dialog", { name: /Close the enquiry/ })).toBe(dialog);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you when a move needs a recent sign-in (STF-65)", async () => {
    updateEnquiry.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    renderConversation();
    fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To change this enquiry, sign in again.",
    );
    expect(screen.queryByRole("alert", { name: "Could not assign" })).toBeNull();
  });

  it("shows only the inline error on the one-field note form, with focus on the note (STF-67)", async () => {
    renderConversation();
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Write a note before adding it.")).toBeInTheDocument();
    expect(screen.queryByText("There is a problem")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Note/ }));
    expect(addEnquiryNote).not.toHaveBeenCalled();
  });
});
