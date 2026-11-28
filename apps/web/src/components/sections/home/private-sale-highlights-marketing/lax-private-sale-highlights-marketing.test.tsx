import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LaxPrivateSaleHighlightsMarketing } from "./lax-private-sale-highlights-marketing";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

describe("LaxPrivateSaleHighlightsMarketing", () => {
  it("always invites a conversation and shows no lots", () => {
    render(<LaxPrivateSaleHighlightsMarketing />);
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute(
      "href",
      "/contact#message",
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
