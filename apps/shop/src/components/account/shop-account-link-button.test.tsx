// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ShopAccountLinkButton } from "./shop-account-shell";

describe("ShopAccountLinkButton (CSW-24)", () => {
  afterEach(cleanup);

  it("is the flat primary CTA by default, like basket Checkout", () => {
    render(<ShopAccountLinkButton href="/artworks" label="Sign in again" />);
    const { className } = screen.getByRole("link", { name: "Sign in again" });
    expect(className).toContain("bg-lax-ink");
    expect(className).not.toContain("bg-primary");
    expect(className).not.toMatch(/(^|\s)shadow(\s|$)/);
  });

  it("keeps the outline look for the second action", () => {
    render(
      <ShopAccountLinkButton href="/artworks" label="Continue browsing" variant="secondary" />,
    );
    const { className } = screen.getByRole("link", { name: "Continue browsing" });
    expect(className).toContain("border-lax-control-edge");
    expect(className).not.toContain("bg-lax-ink");
  });
});
