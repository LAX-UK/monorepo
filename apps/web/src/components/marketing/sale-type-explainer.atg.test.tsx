import { SaleFormatExplainerPanel } from "@/components/marketing/sale-type-explainer";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

afterEach(cleanup);

describe("the ATG explainer popover", () => {
  it("reads each step as one sentence, never repeating its title", () => {
    render(<SaleFormatExplainerPanel context={{ deliveryMode: "online", platform: "atg" }} />);
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent?.replace(/\s+/g, " "));
    expect(steps[0]).toContain(
      "Sign in at auctions.lax.bid with your lax account. No new account needed.",
    );
    expect(steps[1]).toContain("Register for this sale there.");
    expect(steps[2]).toContain("Bid there. ");
    for (const step of steps) expect(step).not.toMatch(/:/);
    expect(steps.join(" ")).not.toMatch(/Register for this sale Register for this sale/);
  });

  it("keeps the colon between a title and its text for every other format", () => {
    render(<SaleFormatExplainerPanel context={{ deliveryMode: "online" }} />);
    for (const li of screen.getAllByRole("listitem")) expect(li.textContent).toContain(":");
  });
});
