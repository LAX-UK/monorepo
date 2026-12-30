import TaskLayout from "@/app/(task)/layout";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/login";
let search = "";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock("@/lib/analytics/consent/context", () => ({
  useConsent: () => ({ openPreferences: vi.fn() }),
}));

afterEach(() => {
  pathname = "/login";
  search = "";
  cleanup();
});

describe("TaskLayout", () => {
  it("shows the lax bid lockup and a Back to lax bid link, and omits legacy header chrome", () => {
    render(
      <TaskLayout>
        <p>Page content</p>
      </TaskLayout>,
    );

    expect(screen.getByRole("link", { name: "lax bid home" })).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("img", { hidden: true, name: "LAX Bid" })).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Back to lax bid" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Back to gallery" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Browse catalogue" })).not.toBeInTheDocument();
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("ends the page with the compact footer", () => {
    render(
      <TaskLayout>
        <p>Page content</p>
      </TaskLayout>,
    );

    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("London Auction Xchange");
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute("href", "/faq");
  });

  it("lines the footer up with the task page column", () => {
    render(
      <TaskLayout>
        <p>Page content</p>
      </TaskLayout>,
    );

    const column = screen.getByRole("contentinfo").parentElement;
    expect(column?.className).toContain("max-w-[var(--auth-column,528px)]");
    expect(column?.className).toContain("px-6");
  });

  it("sets the client density for every kit control on a task page", () => {
    render(
      <TaskLayout>
        <p>Page content</p>
      </TaskLayout>,
    );

    expect(screen.getByText("Page content").closest("[data-lax-density]")).toHaveAttribute(
      "data-lax-density",
      "client",
    );
  });

  it("omits task header chrome throughout onboarding", () => {
    pathname = "/onboarding/interests";

    render(
      <TaskLayout>
        <p>Onboarding content</p>
      </TaskLayout>,
    );

    expect(screen.queryByRole("link", { name: "Back to lax bid" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "lax bid home" })).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByText("Onboarding content")).toBeInTheDocument();
  });

  it("sends the LAX Auctions sign-in page's back link to the exact page it came from", () => {
    pathname = "/auctions-sign-in";
    search = "returnUrl=/lot/9";

    render(
      <TaskLayout>
        <p>Sign-in content</p>
      </TaskLayout>,
    );

    const links = screen.getAllByRole("link", { name: "Back to LAX Auctions", hidden: true });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(new URL(link.getAttribute("href") ?? "").pathname).toBe("/lot/9");
    }
    expect(screen.queryByRole("link", { name: "Back to gallery" })).not.toBeInTheDocument();
  });
});
