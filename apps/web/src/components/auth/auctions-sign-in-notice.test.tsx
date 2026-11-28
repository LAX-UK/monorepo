import { AuctionsSignInNotice } from "@/components/auth/auctions-sign-in-notice";
import { AUCTIONS_NOTICES, type AuctionsNoticeKind } from "@/lib/auth/auctions-sign-in-notices";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const AUCTIONS = "https://auctions.lax.bid/";
const KINDS = Object.keys(AUCTIONS_NOTICES) as AuctionsNoticeKind[];

describe("AuctionsSignInNotice", () => {
  it("offers Back to LAX Auctions as the main action when there is nothing else to do", () => {
    render(<AuctionsSignInNotice kind="invalid_link" backToAuctionsHref={AUCTIONS} />);
    expect(
      screen.getByRole("heading", { name: "This sign-in link isn't valid" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Go back to LAX Auctions and choose Sign in again.")).toBeVisible();
    const links = screen.getAllByRole("link", { name: "Back to LAX Auctions" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", AUCTIONS);
  });

  it("keeps the page's own action first and still links back to LAX Auctions", () => {
    render(
      <AuctionsSignInNotice
        kind="staff"
        backToAuctionsHref={AUCTIONS}
        action={{ href: "/api/auth/login?switch=1", label: "Use another account" }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Staff accounts can't bid on LAX Auctions" }),
    ).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveTextContent("Use another account");
    expect(first).toHaveAttribute("href", "/api/auth/login?switch=1");
    expect(second).toHaveTextContent("Back to LAX Auctions");
    expect(second).toHaveAttribute("href", AUCTIONS);
  });

  it.each(KINDS)("states the problem as the %s heading, with its line", (kind) => {
    render(<AuctionsSignInNotice kind={kind} backToAuctionsHref={AUCTIONS} />);
    const { title, description } = AUCTIONS_NOTICES[kind];
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(description)).toBeVisible();
    expect(title).not.toBe("Sign in to LAX Auctions");
  });

  it("puts the buttons on the page, not in a bordered card", () => {
    const { container } = render(
      <AuctionsSignInNotice kind="invalid_link" backToAuctionsHref={AUCTIONS} />,
    );
    expect(container.querySelector('[class*="border-border-hairline"]')).toBeNull();
  });
});
