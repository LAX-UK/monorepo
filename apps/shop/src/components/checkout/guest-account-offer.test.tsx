/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GuestAccountOffer } from "./guest-account-offer";

describe("GuestAccountOffer (CSW-111)", () => {
  afterEach(cleanup);

  it("offers the account with the same words as every other product: Create account", () => {
    render(<GuestAccountOffer email="guest@example.com" headingId="offer" />);
    const action = screen.getByRole("link", { name: "Create account" });
    expect(action.getAttribute("href")).toContain(encodeURIComponent("guest@example.com"));
    expect(screen.queryByText(/create your lax account/i)).toBeNull();
    // The sentence above the button is prose and still says what the account is.
    expect(screen.getByRole("region").textContent).toContain("Create a lax account with");
  });
});
