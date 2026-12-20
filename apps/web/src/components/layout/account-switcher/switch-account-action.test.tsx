import type { AccountChrome } from "@/lib/navigation/account-switcher-model";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountChromeProvider } from "./account-chrome-context";

const switchState: { pendingId: string | null } = { pendingId: null };
vi.mock("./use-account-switch", () => ({
  useAccountSwitch: () => ({
    pendingId: switchState.pendingId,
    failure: null,
    choose: vi.fn(),
    retry: vi.fn(),
  }),
}));

const { SwitchAccountAction } = await import("./switch-account-action");

const option = (id: string, name: string, current: boolean) => ({
  id,
  kind: "organisation" as const,
  name,
  detail: "Owner",
  initials: name.slice(0, 2).toUpperCase(),
  current,
  underReview: false,
});

const account: AccountChrome = {
  current: option("north", "Northbank Gallery", true),
  switcher: {
    options: [option("north", "Northbank Gallery", true), option("harbour", "Harbour Art", false)],
    pendingInvitations: 0,
    invitationsHref: "/organisations/invitations",
    accountsHref: "/organisations",
    registerHref: "/onboarding/organisation?fresh=1",
  },
};

function renderAction() {
  return render(
    <AccountChromeProvider account={account}>
      <SwitchAccountAction destination="/organisation" emphasis="primary" />
    </AccountChromeProvider>,
  );
}

describe("SwitchAccountAction", () => {
  beforeEach(() => {
    switchState.pendingId = null;
  });

  it("is a plain trigger when nothing is switching", () => {
    renderAction();
    const trigger = screen.getByTestId("no-access-switch");
    expect(trigger).not.toHaveAttribute("aria-busy");
    expect(trigger.querySelector("[data-lax-busy-mark]")).toBeNull();
    expect(trigger).toHaveTextContent("Switch account");
  });

  it("shows it is busy while a switch runs, and keeps its label", () => {
    switchState.pendingId = "harbour";
    renderAction();
    const trigger = screen.getByTestId("no-access-switch");
    expect(trigger).toHaveAttribute("aria-busy", "true");
    expect(trigger.querySelector("[data-lax-busy-mark]")).not.toBeNull();
    expect(trigger).toHaveTextContent("Switch account");
  });

  it("still opens and closes the list with the trigger while a switch runs", () => {
    switchState.pendingId = "harbour";
    renderAction();
    const trigger = screen.getByTestId("no-access-switch");
    expect(screen.queryByRole("dialog", { name: "Switch account" })).toBeNull();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Switch account" })).toBeVisible();
    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog", { name: "Switch account" })).toBeNull();
  });

  it("renders nothing for someone with one account", () => {
    const { container } = render(
      <AccountChromeProvider account={{ ...account, switcher: null }}>
        <SwitchAccountAction destination="/organisation" emphasis="secondary" />
      </AccountChromeProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
