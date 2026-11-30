import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const detail = vi.fn();
const requestIncrease = vi.fn();

vi.mock("@/lib/telephone/telephone-booking-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/telephone/telephone-booking-api")>()),
  fetchTelephoneBookingDetail: (...args: unknown[]) => detail(...args),
  requestTelephoneBookingLimitIncrease: (...args: unknown[]) => requestIncrease(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

import { TelephoneBidDetailContent } from "./telephone-bid-detail-content";

describe("TelephoneBidDetailContent limit increase", () => {
  it("sends the checked amount to the API in major units", async () => {
    detail.mockResolvedValue({
      kind: "found",
      booking: {
        id: "booking-1",
        status: "confirmed",
        phoneE164: "+447700900123",
        authorizedMax: "10000.00",
        limitIncreaseRequestedAt: null,
        limitIncreaseAmount: null,
        buyerNotes: null,
        createdAt: "2026-01-01T10:00:00.000Z",
        saleTitle: "Spring sale",
        linkedBids: [],
      },
    });
    requestIncrease.mockResolvedValue({ ok: true, booking: {} });
    render(<TelephoneBidDetailContent bookingId="booking-1" />);

    const input = await screen.findByLabelText("New authorised maximum");
    fireEvent.change(input, { target: { value: "12,500.50" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    await waitFor(() => expect(requestIncrease).toHaveBeenCalledWith("booking-1", 12500.5));
  });
});
