import { AuctionsSignInNotice } from "@/components/auth/auctions-sign-in-notice";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const AUCTIONS = "https://auctions.lax.bid/";

describe("AuctionsSignInNotice", () => {
  it("offers Back to LAX Auctions as the main action when there is nothing else to do", () => {
    render(
      <AuctionsSignInNotice
        title="This sign-in link has expired or isn't valid"
        description="Go back to LAX Auctions and choose Sign in again."
        backToAuctionsHref={AUCTIONS}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "This sign-in link has expired or isn't valid" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Go back to LAX Auctions and choose Sign in again.")).toBeVisible();
    const links = screen.getAllByRole("link", { name: "Back to LAX Auctions" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", AUCTIONS);
  });

  it("keeps the page's own action first and still links back to LAX Auctions", () => {
    render(
      <AuctionsSignInNotice
        description="Staff accounts can't be used to bid on LAX Auctions."
        backToAuctionsHref={AUCTIONS}
        action={{ href: "/contact", label: "Contact us" }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Sign in to LAX Auctions" })).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveTextContent("Contact us");
    expect(first).toHaveAttribute("href", "/contact");
    expect(second).toHaveTextContent("Back to LAX Auctions");
    expect(second).toHaveAttribute("href", AUCTIONS);
  });
});
