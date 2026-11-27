import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const saveAction = vi.fn();

vi.mock("@/lib/actions/auctions-sign-in", () => ({
  saveAuctionsSignInDetailsAction: (input: unknown) => saveAction(input),
}));

const continueUrl = "https://auth.lax.bid/account/authorise/?tenantId=t";

function renderForm(defaults = { firstName: "", lastName: "", number: "" }) {
  return render(
    <AuctionsSignInDetailsForm
      continueUrl={continueUrl}
      defaultValues={{
        firstName: defaults.firstName,
        lastName: defaults.lastName,
        phone: { country: "GB", number: defaults.number },
      }}
    />,
  );
}

afterEach(() => {
  saveAction.mockReset();
  vi.unstubAllGlobals();
});

describe("AuctionsSignInDetailsForm", () => {
  it("shows every problem before saving anything", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText("Enter your first name")).toBeInTheDocument();
    expect(screen.getByText("Enter your last name")).toBeInTheDocument();
    expect(screen.getByText("Enter your mobile number")).toBeInTheDocument();
    expect(screen.getAllByText("Check the details below.").length).toBeGreaterThan(0);
    expect(saveAction).not.toHaveBeenCalled();
  });

  it("saves the raw values, then continues to LAX Auctions", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    saveAction.mockResolvedValue({ ok: true });
    renderForm({ firstName: "Jane", lastName: "Smith", number: "07400 123456" });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(continueUrl));
    expect(saveAction).toHaveBeenCalledWith({
      firstName: "Jane",
      lastName: "Smith",
      phone: { country: "GB", number: "07400 123456" },
    });
  });

  it("stays on the page when saving fails", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    saveAction.mockResolvedValue({ ok: false, error: "Server error" });
    renderForm({ firstName: "Jane", lastName: "Smith", number: "07400 123456" });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(
      await screen.findByText("We couldn't save your details. Try again."),
    ).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });
});
