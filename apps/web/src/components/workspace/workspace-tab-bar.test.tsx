import { getClientMobileTabs, getClientNavSections } from "@/lib/navigation/client-nav-model";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceTabBar } from "./workspace-tab-bar";

vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));

const scope = {
  context: { kind: "personal" as const },
  hasSubmissions: false,
};

const account = {
  current: {
    id: "me",
    kind: "personal" as const,
    name: "Personal",
    detail: "Jordan Hale",
    initials: "JH",
    current: true,
    underReview: false,
  },
  switcher: null,
};

const familyLinks = [
  { id: "art", label: "lax art", href: "https://art.example.test", current: false },
  { id: "shop", label: "lax shop", href: "https://shop.example.test", current: false },
  { id: "bid", label: "lax bid", href: "https://bid.example.test", current: true },
  { id: "account", label: "lax account", href: "https://account.example.test", current: false },
] as const;

function renderBar() {
  return render(
    <WorkspaceTabBar
      tabs={getClientMobileTabs(scope)}
      sections={getClientNavSections(scope)}
      account={account}
      pathname="/home"
      counts={{ needsYou: {}, unread: 0 }}
      familyLinks={familyLinks}
    />,
  );
}

describe("WorkspaceTabBar More sheet", () => {
  it("lists the lax family last, with the current product marked", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: /^More/ }));
    const family = screen.getByRole("navigation", { name: "lax family menu" });
    const links = within(family).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "lax art",
      "lax shop",
      "lax bidYou're here",
      "lax account",
    ]);
    expect(within(family).getByRole("link", { name: /lax bid/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    const pages = screen.getByRole("navigation", { name: "Bid, all pages" });
    expect(pages.compareDocumentPosition(family) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("closes the sheet once a family link is chosen", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: /^More/ }));
    fireEvent.click(screen.getByRole("link", { name: "lax shop" }));
    expect(screen.queryByRole("navigation", { name: "lax family menu" })).toBeNull();
  });
});
