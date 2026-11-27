import { AuctionsSignInDetailsForm } from "@/components/auth/auctions-sign-in-details-form";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const save = vi.fn();

vi.mock("@/lib/auth/services/auctions-sign-in.client", () => ({
  saveAuctionsSignInDetails: (...args: unknown[]) => save(...args),
}));

const params = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/",
};

function renderForm(defaults = { firstName: "", lastName: "", number: "" }) {
  return render(
    <AuctionsSignInDetailsForm
      params={params}
      defaultValues={{
        firstName: defaults.firstName,
        lastName: defaults.lastName,
        phone: { country: "GB", number: defaults.number },
      }}
    />,
  );
}

afterEach(() => {
  save.mockReset();
  vi.unstubAllGlobals();
});

describe("AuctionsSignInDetailsForm", () => {
  it("lists every problem in the summary and under each field", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect((await screen.findAllByText("Enter your first name")).length).toBe(2);
    expect(screen.getAllByText("Enter your last name").length).toBe(2);
    expect(screen.getAllByText("Enter your mobile number").length).toBe(2);
    expect(save).not.toHaveBeenCalled();
  });

  it("saves the raw values, then goes to LAX Auctions", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    save.mockResolvedValue({
      ok: true,
      next: { status: "ready", location: "https://id/signin-sso" },
    });
    renderForm({ firstName: "Jane", lastName: "Smith", number: "07400 123456" });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://id/signin-sso"));
    expect(save).toHaveBeenCalledWith(
      { firstName: "Jane", lastName: "Smith", phone: { country: "GB", number: "07400 123456" } },
      params,
    );
  });

  it("stays on the page with a message when saving fails", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    save.mockResolvedValue({ ok: false, message: "We couldn't save your details. Try again." });
    renderForm({ firstName: "Jane", lastName: "Smith", number: "07400 123456" });
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(
      await screen.findByText("We couldn't save your details. Try again."),
    ).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });
});
