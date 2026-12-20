import type { AccountChrome } from "@/lib/navigation/account-switcher-model";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const switchState: { pendingId: string | null } = { pendingId: null };
vi.mock("./use-account-switch", () => ({
  useAccountSwitch: () => ({ pendingId: switchState.pendingId, choose: vi.fn() }),
}));
vi.mock("@/components/layout/acting-as-tooltip", () => ({
  ActingAsTooltip: ({ children }: { children: ReactNode }) => children,
}));

const { AccountSwitcher } = await import("./account-switcher");

const current = {
  id: "northbank",
  kind: "organisation" as const,
  name: "Northbank Gallery",
  detail: "Admin",
  initials: "NG",
  current: true,
  underReview: false,
};

const withOrganisations: AccountChrome = {
  current,
  switcher: {
    options: [current],
    pendingInvitations: 0,
    invitationsHref: "/organisations/invitations",
    accountsHref: "/organisations",
    registerHref: "/onboarding/organisation?fresh=1",
  },
};

describe("AccountSwitcher", () => {
  beforeEach(() => {
    switchState.pendingId = null;
  });

  it("shows the account in use with the person's role", () => {
    render(<AccountSwitcher account={withOrganisations} />);
    const trigger = screen.getByTestId("account-switcher");
    expect(trigger).toHaveTextContent("Northbank Gallery");
    expect(trigger).toHaveTextContent("Admin");
    expect(trigger).toHaveAccessibleName("Account: Northbank Gallery, Admin. Switch account");
  });

  it("renders nothing for someone with no organisation", () => {
    const { container } = render(
      <AccountSwitcher
        account={{
          current: { ...current, kind: "personal", name: "Personal", detail: "Jane Smith" },
          switcher: null,
        }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the account's tile while idle and a busy mark in its place during a switch", () => {
    const { rerender } = render(<AccountSwitcher account={withOrganisations} />);
    const trigger = screen.getByTestId("account-switcher");
    expect(trigger.querySelector("[data-lax-busy-mark]")).toBeNull();
    expect(trigger).toHaveTextContent("NG");

    switchState.pendingId = "harbour";
    rerender(<AccountSwitcher account={withOrganisations} />);
    expect(
      screen.getByTestId("account-switcher").querySelector("[data-lax-busy-mark]"),
    ).not.toBeNull();
    expect(screen.getByTestId("account-switcher")).not.toHaveTextContent("NG");
  });

  it("still opens and closes the list with the trigger while a switch runs", () => {
    switchState.pendingId = "harbour";
    render(<AccountSwitcher account={withOrganisations} />);
    const trigger = screen.getByTestId("account-switcher");
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Switch account" })).toBeVisible();
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog", { name: "Switch account" })).toBeNull();
  });
});
