import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const { AccountLoadError } = await import("./account-load-error");

describe("AccountLoadError", () => {
  it("announces the failure in one assertive live region, with Try again and a way to reach us", () => {
    const onRetry = vi.fn();
    render(
      <AccountLoadError
        title="We couldn't load your bids"
        description="This is on our side."
        onRetry={onRetry}
      />,
    );

    const region = screen.getByRole("alert");
    expect(region).toHaveAttribute("aria-live", "assertive");
    expect(region).toHaveTextContent("We couldn't load your bids");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Contact client services" })).toHaveAttribute(
      "href",
      "/contact",
    );
  });
});
