import { OnsiteAbsenteeBidForm } from "@/components/sections/artwork/onsite/onsite-participation-forms";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const submitAbsenteeBidRequest = vi.fn();
vi.mock("@/app/(marketing)/lot/[slug]/[id]/onsite-participation-actions", () => ({
  submitAbsenteeBidRequest: (...args: unknown[]) => submitAbsenteeBidRequest(...args),
}));

const ctx = { saleTitle: "Evening Sale", lotNumber: 12, lotTitle: "Harbour", lotUrl: "https://x" };

function openForm() {
  render(<OnsiteAbsenteeBidForm ctx={ctx} />);
  fireEvent.click(screen.getByRole("button", { name: "Submit Bid Form" }));
  return screen.getByRole("dialog");
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("OnsiteAbsenteeBidForm", () => {
  beforeEach(() => {
    submitAbsenteeBidRequest.mockReset();
    submitAbsenteeBidRequest.mockResolvedValue({ ok: false, error: "Not now" });
  });

  it("is a money field with a leading £ and the decimal keypad", () => {
    openForm();
    const amount = screen.getByLabelText("Maximum hammer bid");
    expect(amount).toHaveAttribute("inputmode", "decimal");
    expect(amount.parentElement?.textContent).toContain("£");
  });

  it("sends £5,000 typed with a comma as 500,000 pence, not 500 (CSW-12)", async () => {
    openForm();
    fill("Maximum hammer bid", "5,000");
    fill("Full name", "Ada Lovelace");
    fill("Email", "ada@example.com");
    fill("Phone", "07700 900123");
    fill("Billing address", "1 Test Street, London");
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    await waitFor(() => expect(submitAbsenteeBidRequest).toHaveBeenCalledTimes(1));
    expect(submitAbsenteeBidRequest.mock.calls[0]?.[1]).toMatchObject({
      maxHammerBidPence: 500_000,
    });
  });

  it("asks for the maximum when it is left empty", async () => {
    openForm();
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    expect(await screen.findAllByText("Enter your maximum hammer bid")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Enter your maximum hammer bid" })).toBeInTheDocument();
    expect(submitAbsenteeBidRequest).not.toHaveBeenCalled();
  });

  it("shows a failed request in a danger notice", async () => {
    openForm();
    fill("Maximum hammer bid", "5,000");
    fill("Full name", "Ada Lovelace");
    fill("Email", "ada@example.com");
    fill("Phone", "07700 900123");
    fill("Billing address", "1 Test Street, London");
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    const notice = await screen.findByText("Not now");
    expect(notice.closest("[data-tone='danger']")).not.toBeNull();
  });

  it("moves focus to a failed request's notice so it is announced", async () => {
    openForm();
    fill("Maximum hammer bid", "5,000");
    fill("Full name", "Ada Lovelace");
    fill("Email", "ada@example.com");
    fill("Phone", "07700 900123");
    fill("Billing address", "1 Test Street, London");
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Not now");
    await waitFor(() => expect(notice.parentElement).toHaveFocus());
  });

  it("clears errors and the page title prefix when the dialog closes", async () => {
    document.title = "Lot 12";
    openForm();
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    await screen.findByRole("link", { name: "Enter your maximum hammer bid" });
    expect(document.title).toBe("Error: Lot 12");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(document.title).toBe("Lot 12"));
    fireEvent.click(screen.getByRole("button", { name: "Submit Bid Form" }));
    expect(screen.queryByRole("link", { name: "Enter your maximum hammer bid" })).toBeNull();
  });

  it("marks its trigger as opening a dialog and reflects whether it is open", () => {
    render(<OnsiteAbsenteeBidForm ctx={ctx} />);
    const trigger = screen.getByRole("button", { name: "Submit Bid Form" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("opens in the kit dialog", () => {
    const dialog = openForm();
    expect(dialog).toHaveAccessibleName("Submit absentee bid");
  });
});
