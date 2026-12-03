import { TelephoneBookingRequestForm } from "@/components/marketing/telephone-booking-request-form";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createTelephoneBooking = vi.fn();
vi.mock("@/lib/telephone/telephone-booking-api", () => ({
  createTelephoneBooking: (...args: unknown[]) => createTelephoneBooking(...args),
}));

const individual = "6f1b3a0e-1b1e-4c52-9c47-2b5d0a9f1a11";
const company = "7a2c4b1f-2c2f-4d63-8d58-3c6e1b0a2b22";
const entities = [
  { id: company, displayName: "Harbour Ltd", memberRole: "owner" },
  { id: individual, displayName: "Robert", memberRole: "individual" },
];

function renderForm(props: Partial<React.ComponentProps<typeof TelephoneBookingRequestForm>> = {}) {
  const onBooked = vi.fn();
  render(
    <TelephoneBookingRequestForm
      saleId="sale-1"
      buyerEntities={entities}
      contactNumber="+44 7700 900123"
      submitLabel="Submit request"
      onBooked={onBooked}
      {...props}
    />,
  );
  return { onBooked };
}

describe("TelephoneBookingRequestForm", () => {
  beforeEach(() => {
    createTelephoneBooking.mockReset();
  });

  it("starts on the individual profile and offers every profile", () => {
    renderForm();
    const select = screen.getByLabelText("Buyer profile");
    expect(select).toHaveValue(individual);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Harbour Ltd",
      "Robert",
    ]);
  });

  it("asks for a profile when there is none to start on", async () => {
    renderForm({ buyerEntities: [] });
    expect(screen.getByLabelText("Buyer profile")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    expect(await screen.findAllByText("Select a buyer profile")).toHaveLength(2);
    expect(createTelephoneBooking).not.toHaveBeenCalled();
  });

  it("books the lot it is given and passes the booking on", async () => {
    const booking = { id: "booking-1" };
    createTelephoneBooking.mockResolvedValue({ ok: true, booking });
    const { onBooked } = renderForm({ lotIds: ["lot-1"] });
    fireEvent.change(screen.getByLabelText("Buyer profile"), { target: { value: company } });
    fireEvent.change(screen.getByLabelText(/^Notes for the clerk/), {
      target: { value: "  Call after 6pm " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(booking));
    expect(createTelephoneBooking).toHaveBeenCalledWith({
      saleId: "sale-1",
      buyerLegalEntityId: company,
      lotIds: ["lot-1"],
      buyerNotes: "Call after 6pm",
    });
  });

  it("books the whole sale when no lot is given", async () => {
    createTelephoneBooking.mockResolvedValue({ ok: true, booking: { id: "b" } });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    await waitFor(() => expect(createTelephoneBooking).toHaveBeenCalledTimes(1));
    expect(createTelephoneBooking.mock.calls[0]?.[0]).not.toHaveProperty("lotIds");
  });

  it("says which number will be called", () => {
    renderForm();
    expect(screen.getByText(/We will call \+44 7700 900123/)).toBeInTheDocument();
  });
});
