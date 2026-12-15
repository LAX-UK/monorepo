/** @vitest-environment jsdom */
import { ShopInlineLink } from "@/components/shop-inline-link";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-next-link="" {...rest}>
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

  it("renders downloads as a plain anchor, not next/link", () => {
    render(
      <ShopInlineLink href="/orders/guest/invoice" download>
        Download invoice (PDF)
      </ShopInlineLink>,
    );
    const link = screen.getByRole("link", { name: "Download invoice (PDF)" });
    expect(link.tagName).toBe("A");
    expect(link.hasAttribute("download")).toBe(true);
    expect(link.hasAttribute("data-next-link")).toBe(false);
  });

  it("renders mailto:, tel: and external URLs as plain anchors", () => {
    render(
      <>
        <ShopInlineLink href="mailto:help@example.com">Mail</ShopInlineLink>
        <ShopInlineLink href="tel:+441234">Call</ShopInlineLink>
        <ShopInlineLink href="https://x.example">Out</ShopInlineLink>
      </>,
    );
    for (const name of ["Mail", "Call", "Out"]) {
      expect(screen.getByRole("link", { name }).hasAttribute("data-next-link")).toBe(false);
    }
  });

  it("uses next/link for internal routes", () => {
    render(<ShopInlineLink href="/help">Help</ShopInlineLink>);
    expect(screen.getByRole("link", { name: "Help" }).hasAttribute("data-next-link")).toBe(true);
  });
});
