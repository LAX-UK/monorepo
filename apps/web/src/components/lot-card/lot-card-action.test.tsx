import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotCardAction } from "./lot-card-action";

describe("LotCardAction", () => {
  it("draws Bid, which goes where the card goes, as a cue and not a second link", () => {
    render(<LotCardAction action={{ kind: "bid", label: "Bid", href: "/lot/a/1" }} />);
    expect(screen.queryByRole("link")).toBeNull();
    const cue = screen.getByText("Bid");
    expect(cue).toHaveAttribute("aria-hidden", "true");
    expect(cue).toHaveClass("pointer-events-none");
    expect(cue.closest(".z-10")).toBeNull();
  });

  it.each([
    ["leave_bid", "Leave a bid", "/lot/a/1?bid=open"],
    ["register", "Register to bid", "/sales/s/register"],
  ] as const)("keeps %s a real link, raised above the card's link layer", (kind, label, href) => {
    render(<LotCardAction action={{ kind, label, href }} />);
    const link = screen.getByRole("link", { name: label });
    expect(link.getAttribute("href")).toBe(href);
    expect(link.closest(".z-10")).not.toBeNull();
  });
});
