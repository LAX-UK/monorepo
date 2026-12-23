import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotCardAction, lotCardGridAction } from "./lot-card-action";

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

describe("lotCardGridAction", () => {
  const lot = { status: "active", href: "/lot/a/1" } as const;

  it("draws Bid on an open lot of a grid with no sale, for a viewer who may take part", () => {
    render(<div>{lotCardGridAction(lot, true)}</div>);
    expect(screen.getByText("Bid")).toBeInTheDocument();
  });

  it("draws nothing for a viewer who may not take part (staff)", () => {
    expect(lotCardGridAction(lot, false)).toBeNull();
  });

  it("draws nothing while the viewer read is pending", () => {
    expect(lotCardGridAction(lot, null)).toBeNull();
  });

  it("draws nothing on a lot of an in-room-only sale, whoever is looking", () => {
    expect(lotCardGridAction({ ...lot, inRoomOnly: true }, true)).toBeNull();
  });
});
