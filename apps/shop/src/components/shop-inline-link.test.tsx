/** @vitest-environment jsdom */
import { ShopInlineLink } from "@/components/shop-inline-link";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("ShopInlineLink", () => {
  it("is the kit's inline link in Shop's link colour", () => {
    render(<ShopInlineLink href="/help">Help and contact</ShopInlineLink>);
    const link = screen.getByRole("link", { name: "Help and contact" });
    expect(link.getAttribute("href")).toBe("/help");
    expect(link.className).toContain("underline");
    expect(link.className).toContain("lax-focus");
    expect(link.className).toContain("text-link");
    expect(link.className).not.toContain("text-inherit");
  });

  it("keeps the caller's own classes and anchor attributes", () => {
    render(
      <ShopInlineLink href="https://carrier.example/track" target="_blank" className="extra">
        Track
      </ShopInlineLink>,
    );
    const link = screen.getByRole("link", { name: "Track" });
    expect(link.className).toContain("extra");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
