import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BidClientLockup } from "./bid-client-lockup";
import { BidHeaderLockup } from "./bid-header-lockup";

const sizes = (container: HTMLElement) =>
  [...container.querySelectorAll("svg")].map((svg) => svg.getAttribute("class"));

describe("BidClientLockup", () => {
  it("is labelled and sized as the public header lockup", () => {
    const client = render(<BidClientLockup />);
    const clientLink = screen.getByRole("link", { name: "lax bid home" });
    const clientSizes = sizes(client.container);
    client.unmount();
    const publicHeader = render(<BidHeaderLockup />);
    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAccessibleName(
      clientLink.getAttribute("aria-label") ?? "",
    );
    expect(clientSizes).toHaveLength(3);
    expect(clientSizes).toEqual(sizes(publicHeader.container));
  });

  it("goes to the public home unless told where", () => {
    const { rerender } = render(<BidClientLockup />);
    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAttribute("href", "/");
    rerender(<BidClientLockup href="/home" />);
    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAttribute("href", "/home");
  });

  it("draws the full lockup at 28px for the workspace bar, and 40px otherwise", () => {
    const { container, rerender } = render(<BidClientLockup />);
    const full = () => container.querySelectorAll("svg")[2]?.getAttribute("class") ?? "";
    expect(full()).toContain("h-10");
    rerender(<BidClientLockup href="/home" size="bar" />);
    expect(full()).toContain("h-7");
    expect(full()).not.toContain("h-10");
  });
});
