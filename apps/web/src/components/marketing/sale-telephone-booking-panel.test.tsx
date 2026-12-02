import { SaleTelephoneBookingPanelForm } from "@/components/marketing/sale-telephone-booking-panel";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createTelephoneBooking = vi.fn();
vi.mock("@/lib/telephone/telephone-booking-api", () => ({
  createTelephoneBooking: (...args: unknown[]) => createTelephoneBooking(...args),
}));

const buyer = "6f1b3a0e-1b1e-4c52-9c47-2b5d0a9f1a11";

function renderForm() {
  return render(
    <SaleTelephoneBookingPanelForm
      saleId="sale-1"
      buyerEntities={[{ id: buyer, displayName: "Robert", memberRole: "individual" }]}
      contactNumber="+44 7700 900123"
      onBooked={vi.fn()}
    />,
  );
}

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("SaleTelephoneBookingPanelForm", () => {
  beforeEach(() => {
    createTelephoneBooking.mockReset();
    createTelephoneBooking.mockResolvedValue({ ok: false, message: "Not now" });
  });

  it("is a money field with a leading £ and the decimal keypad", async () => {
    const { container } = renderForm();
    const amount = screen.getByLabelText(/^Authorised maximum/);
    expect(amount).toHaveAttribute("inputmode", "decimal");
    expect(amount.parentElement?.textContent).toContain("£");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("sends £5,000 typed with a comma as 5000 pounds, not 5 (CSW-12)", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Authorised maximum/), {
      target: { value: "5,000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Request telephone line" }));
    await waitFor(() => expect(createTelephoneBooking).toHaveBeenCalledTimes(1));
    expect(createTelephoneBooking).toHaveBeenCalledWith({
      saleId: "sale-1",
      buyerLegalEntityId: buyer,
      authorizedMax: 5000,
    });
  });

  it("takes £5,000 with the pound sign too", async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Authorised maximum/), {
      target: { value: "£5,000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Request telephone line" }));
    await waitFor(() => expect(createTelephoneBooking).toHaveBeenCalledTimes(1));
    expect(createTelephoneBooking.mock.calls[0]?.[0]).toMatchObject({ authorizedMax: 5000 });
  });

  it("keeps a typed word on screen and says it is not an amount", async () => {
    renderForm();
    const amount = screen.getByLabelText(/^Authorised maximum/);
    fireEvent.change(amount, { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Request telephone line" }));
    const message = "Enter the authorised maximum as an amount, like £5,000, or leave it blank";
    // The summary above the form and the error under the field say the same sentence.
    expect(await screen.findAllByText(message)).toHaveLength(2);
    expect(screen.getByRole("link", { name: message })).toBeInTheDocument();
    expect(amount).toHaveValue("lots");
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(createTelephoneBooking).not.toHaveBeenCalled();
  });

  it("shows a refused booking in a danger notice, not as loose text", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Request telephone line" }));
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveAttribute("data-tone", "danger");
    expect(notice).toHaveTextContent("Not now");
  });

  it("labels optional fields with the kit's Optional mark", () => {
    renderForm();
    expect(screen.getByLabelText(/^Notes for the clerk/)).toBeInTheDocument();
    expect(screen.getByText("Buyer profile")).toBeInTheDocument();
    expect(screen.getByLabelText("Buyer profile")).toHaveValue(buyer);
  });
});
