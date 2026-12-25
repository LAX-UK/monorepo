import { AtgBidsPointer } from "@/components/dashboard/bids/atg-bids-pointer";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const pointer = {
  lead: "Bids in sales on ATG are on ",
  linkText: "auctions.lax.bid",
  href: "https://auctions.lax.bid/",
};

describe("AtgBidsPointer", () => {
  it("reads as one sentence with the address as the link", () => {
    render(<AtgBidsPointer pointer={pointer} />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Bids in sales on ATG are on auctions.lax.bid",
    );
    const link = screen.getByRole("link", { name: "auctions.lax.bid" });
    expect(link).toHaveAttribute("href", "https://auctions.lax.bid/");
  });

  it("opens in the same tab, like the ATG sale panel's links", () => {
    render(<AtgBidsPointer pointer={pointer} />);
    const link = screen.getByRole("link", { name: "auctions.lax.bid" });
    expect(link).not.toHaveAttribute("target");
    expect(link.querySelector("svg[aria-hidden]")).not.toBeNull();
  });
});
