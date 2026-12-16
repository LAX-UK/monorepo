import { sendConsignmentMessageAction } from "@/lib/actions/consignment-messages";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConsignmentMessageComposer } from "./consignment-message-composer";

vi.mock("@/lib/actions/consignment-messages", () => ({ sendConsignmentMessageAction: vi.fn() }));
vi.mock("@/hooks/use-upload-object-lifecycle", () => ({ uploadObjectFile: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("ConsignmentMessageComposer", () => {
  beforeEach(() => vi.mocked(sendConsignmentMessageAction).mockReset());

  it("keeps a message that could not be sent, in a danger notice with Retry and Discard", async () => {
    vi.mocked(sendConsignmentMessageAction).mockResolvedValue({
      ok: false,
      error: "The message could not be sent.",
    });
    render(
      <ConsignmentMessageComposer
        submissionId="s1"
        placeholder="Write to your specialist"
        viewer={{ name: "Alex Seller", initials: "AS" }}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("data-tone", "danger");
    expect(alert.textContent).toContain("The message could not be sent.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
