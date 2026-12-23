import { SavedReplyDialog } from "@/components/admin/consignment-inbox/saved-reply-dialog";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/consignment-inbox", () => ({
  createSavedReplyAction: vi.fn(),
  updateSavedReplyAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

afterEach(() => vi.clearAllMocks());

describe("SavedReplyDialog", () => {
  it("lists both missing fields in the error summary, and again under each field", () => {
    render(<SavedReplyDialog open onOpenChange={vi.fn()} reply={null} />);

    fireEvent.click(screen.getByRole("button", { name: "Add saved reply" }));

    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(
      within(summary).getByRole("link", { name: "Give the reply a short title." }),
    ).toHaveAttribute("href", expect.stringContaining("-title"));
    expect(within(summary).getByRole("link", { name: "Write the reply." })).toBeInTheDocument();
    expect(screen.getAllByText("Give the reply a short title.")).toHaveLength(2);
    expect(screen.getAllByText("Write the reply.")).toHaveLength(2);
  });

  it("drops a line from the summary once its field is filled", () => {
    render(<SavedReplyDialog open onOpenChange={vi.fn()} reply={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Add saved reply" }));

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Sale date is fixed" } });

    const summary = screen.getByRole("alert", { name: "There is a problem" });
    expect(within(summary).queryByText("Give the reply a short title.")).toBeNull();
    expect(within(summary).getByText("Write the reply.")).toBeInTheDocument();
  });
});
