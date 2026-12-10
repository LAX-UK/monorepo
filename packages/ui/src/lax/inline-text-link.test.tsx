import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InlineTextLink } from "./inline-text-link.js";
import type { LinkProps } from "./link.js";

afterEach(cleanup);

describe("InlineTextLink", () => {
  it("keeps the kit's underline, hover line and focus ring", () => {
    render(<InlineTextLink href="/shop">lax shop</InlineTextLink>);
    const link = screen.getByRole("link", { name: "lax shop" });
    expect(link.getAttribute("href")).toBe("/shop");
    expect(link.className).toContain("underline");
    expect(link.className).toContain("underline-offset-4");
    expect(link.className).toContain("hover:decoration-2");
    expect(link.className).toContain("lax-focus");
  });

  it("takes the sentence's size, weight and colour and wraps as inline text", () => {
    render(<InlineTextLink href="/shop">lax shop</InlineTextLink>);
    const { className } = screen.getByRole("link");
    expect(className).toContain("text-inherit");
    expect(className).not.toMatch(/text-lax-ui|font-medium|inline-flex|text-lax-fg/);
  });

  it("passes anchor attributes through and keeps the caller's class", () => {
    render(
      <InlineTextLink href="/x" data-product="shop" className="w-fit">
        Go
      </InlineTextLink>,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("data-product")).toBe("shop");
    expect(link.className).toContain("w-fit");
  });

  it("uses the app's link component when given one", () => {
    render(
      <InlineTextLink
        href="/y"
        Link={({ href, children, className }: LinkProps) => (
          <a href={href} className={className} data-router="yes">
            {children}
          </a>
        )}
      >
        Go
      </InlineTextLink>,
    );
    expect(screen.getByRole("link").getAttribute("data-router")).toBe("yes");
  });
});
