import { WelcomeBackToast } from "@/components/marketing/welcome-back-toast";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("welcome=back"),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("WelcomeBackToast", () => {
  it("links to My bids as a kit button", () => {
    pathname = "/sales";
    render(<WelcomeBackToast />);
    const link = screen.getByRole("link", { name: "My bids" });
    expect(link.getAttribute("href")).toBe("/bids");
    expect(link.className).toContain("bg-lax-ink");
  });

  it("links to Admin home from an admin page", () => {
    pathname = "/admin/sales";
    render(<WelcomeBackToast />);
    expect(screen.getByRole("link", { name: "Admin home" }).getAttribute("href")).toBe("/admin");
  });
});
