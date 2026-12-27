import type { SessionUser } from "@/lib/data/contracts";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/layout/shell-user-menu", () => ({ ShellUserMenu: () => null }));
vi.mock("@/components/layout/view-as-client/view-as-client-context", () => ({
  useViewingAsClient: () => null,
}));
vi.mock("@/components/layout/view-as-client/view-as-client-menu", () => ({
  ViewAsClientMenu: () => null,
}));
vi.mock("@auction/marketing-ui/lax-family-bar", () => ({ LaxFamilyBar: () => null }));
vi.mock("./phone-account-button", () => ({ PhoneAccountButton: () => null }));

import { BidClientLockup } from "@/components/layout/bid-client-lockup";
import { WorkspaceTopBar } from "./workspace-top-bar";

const USER = { id: "u1", name: "Sam Sample", email: "sam@example.test" } as unknown as SessionUser;
const NO_TITLE = { title: "Home", backHref: null, backLabel: null } as never;

function renderBar(phoneTitle = NO_TITLE, scrolledTitle: string | null = null) {
  return render(
    <WorkspaceTopBar
      user={USER}
      familyLinks={[]}
      lockup={<BidClientLockup href="/home" size="bar" />}
      search={null}
      phoneTitle={phoneTitle}
      scrolledTitle={scrolledTitle}
    />,
  );
}

describe("WorkspaceTopBar logo", () => {
  it("draws the public lax bid lockup, linked to the workspace home, on desktop and phone", () => {
    renderBar();
    const links = screen.getAllByRole("link", { name: "lax bid home" });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute("href", "/home");
    // Mark, phone lockup and full lockup in each link, as the public header draws them.
    expect(screen.getAllByRole("img", { hidden: true, name: "LAX Bid" })).toHaveLength(6);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link", { name: "Bid home" })).toBeNull();
  });

  it("swaps the phone lockup for the page title once the title is showing", () => {
    renderBar(NO_TITLE, "Bids");
    expect(screen.getAllByRole("link", { name: "lax bid home" })).toHaveLength(1);
  });
});
