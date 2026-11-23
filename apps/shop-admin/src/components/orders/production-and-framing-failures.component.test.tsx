// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const createProductionTask = vi.fn();
const updateFramingTask = vi.fn();
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() });

vi.mock("@/server/application/admin-operations-actions.server", () => ({
  createProductionTask,
  updateFramingTask,
  cancelOrderAfterPossession: vi.fn(),
  retryOrderRefund: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/o-1",
}));
vi.mock("sonner", () => ({ toast, Toaster: () => null }));

const { FramingStepButton, SendToProductionButton } = await import("./order-actions.client");

const line = {
  orderLineId: "00000000-0000-4000-8000-0000000000l1",
  kind: "print",
  editionId: "00000000-0000-4000-8000-0000000000e1",
  artworkTitle: "Tide line",
  editionNumber: 2,
} as unknown as AdminOrderDetail["lines"][number];

const task = {
  taskId: "00000000-0000-4000-8000-000000000401",
  status: "queued",
  version: 1,
} as const;

const stepUp = { ok: false, kind: "step_up_required", message: "Sign in again to continue." };
const refused = { ok: false, kind: "failed", message: "The print is not ready to send." };

describe("Send to production", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("keeps a refusal beside the button instead of a toast (STF-65)", async () => {
    createProductionTask.mockResolvedValue(refused);
    render(<SendToProductionButton line={line} />);
    fireEvent.click(screen.getByRole("button", { name: "Send to production" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The print is not ready to send.");
    expect(screen.getByRole("button", { name: "Send to production" })).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you when the server asks for a recent sign-in (STF-65)", async () => {
    createProductionTask.mockResolvedValue(stepUp);
    render(<SendToProductionButton line={line} />);
    fireEvent.click(screen.getByRole("button", { name: "Send to production" }));

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To send Tide line, edition 2 to production, sign in again.",
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("Framing steps", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows why Start framing failed beside the button, where it used to say nothing (STF-65)", async () => {
    updateFramingTask.mockResolvedValue({
      ok: false,
      kind: "conflict",
      message: "This frame changed since you opened the page. Reload and try again.",
    });
    render(<FramingStepButton task={task} label="Framing: Natural oak frame" canMove />);
    fireEvent.click(screen.getByRole("button", { name: "Start framing" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This frame changed");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens Confirm it's you for Mark framed when a recent sign-in is needed", async () => {
    updateFramingTask.mockResolvedValue(stepUp);
    render(
      <FramingStepButton
        task={{ ...task, status: "framing" }}
        label="Framing: Natural oak frame"
        canMove
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Mark framed" }));

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To mark framed, sign in again.",
    );
  });

  it("clears the failure once the step goes through", async () => {
    updateFramingTask.mockResolvedValueOnce(refused).mockResolvedValueOnce({ ok: true, data: {} });
    render(<FramingStepButton task={task} label="Framing: Natural oak frame" canMove />);
    fireEvent.click(screen.getByRole("button", { name: "Start framing" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Start framing" }));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
