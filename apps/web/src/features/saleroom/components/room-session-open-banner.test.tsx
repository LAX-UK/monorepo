import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoomSessionOpenBanner } from "./room-session-open-banner";

const ask = vi.fn();
const clerkClose = vi.fn();

vi.mock("@/components/admin/staff/use-staff-confirm", () => ({
  useStaffConfirm: () => ({ ask, dialog: null }),
}));
vi.mock("@/features/saleroom/lib/clerk-commands.client", () => ({
  clerkClose: (input: unknown) => clerkClose(input),
}));

const leftOpen = { idleHours: 3, saleEndTime: "2026-12-02T17:00:00.000Z" };

describe("RoomSessionOpenBanner", () => {
  beforeEach(() => {
    ask.mockReset();
    clerkClose.mockReset();
  });

  it("says the session is open, how long it has been quiet, and what it blocks", () => {
    render(<RoomSessionOpenBanner saleId="sale-1" leftOpen={leftOpen} />);
    expect(screen.getByText("This room session is still open")).toBeTruthy();
    const body = screen.getByRole("status").textContent ?? "";
    expect(body).toContain("Nothing has happened in the room for 3 hours");
    expect(body).toContain("the sale was due to end at Wed 2 Dec, 17:00 GMT");
    expect(body).toContain(
      "Lots still open will not close on their timer until the session is closed.",
    );
  });

  it("says one hour in the singular", () => {
    render(<RoomSessionOpenBanner saleId="sale-1" leftOpen={{ ...leftOpen, idleHours: 1 }} />);
    expect(screen.getByRole("status").textContent).toContain("for 1 hour and");
  });

  it("asks before closing, then runs the existing close command", async () => {
    clerkClose.mockResolvedValue({ ok: true });
    const onClosed = vi.fn();
    render(<RoomSessionOpenBanner saleId="sale-1" leftOpen={leftOpen} onClosed={onClosed} />);
    fireEvent.click(screen.getByRole("button", { name: "Close session" }));
    expect(clerkClose).not.toHaveBeenCalled();
    const request = ask.mock.calls[0]?.[0];
    expect(request.confirmLabel).toBe("Close session");
    expect(request.tone).toBe("default");
    expect(request.description).toBe(
      "The sale is finished. Closing ends live updates for bidders and staff. Lots still open end within a minute.",
    );
    await expect(request.run({ reason: "", option: false })).resolves.toEqual({ ok: true });
    expect(clerkClose).toHaveBeenCalledWith({ saleId: "sale-1" });
    expect(onClosed).toHaveBeenCalledOnce();
  });

  it("keeps a refusal from the API in the dialog and does not report it closed", async () => {
    clerkClose.mockResolvedValue({ ok: false, error: "Step-up required" });
    const onClosed = vi.fn();
    render(<RoomSessionOpenBanner saleId="sale-1" leftOpen={leftOpen} onClosed={onClosed} />);
    fireEvent.click(screen.getByRole("button", { name: "Close session" }));
    await expect(ask.mock.calls[0]?.[0].run({ reason: "", option: false })).resolves.toEqual({
      ok: false,
      error: "Step-up required",
    });
    expect(onClosed).not.toHaveBeenCalled();
  });
});
