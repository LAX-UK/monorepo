import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/organisation",
}));

let announce: ((accountId: string) => void) | null = null;
vi.mock("@/lib/legal-entity/account-switch-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/legal-entity/account-switch-channel")>()),
  onAccountSwitch: (listener: (accountId: string) => void) => {
    announce = listener;
    return () => {
      announce = null;
    };
  },
}));

let browserAccount: string | undefined = "org-1";
vi.mock("@/lib/legal-entity/client-acting-context", () => ({
  getClientActingLegalEntityId: () => browserAccount,
}));

import {
  leaveTabAccountNotice,
  readTabAccountNotice,
} from "@/lib/navigation/account-notice-tab.client";
import { AccountChangedElsewhere } from "./account-changed-elsewhere";

const FOLLOWED = "You switched to your personal account in another tab, so this tab shows it now.";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
}

const tabNotice = readTabAccountNotice;

describe("AccountChangedElsewhere", () => {
  beforeEach(() => {
    refresh.mockClear();
    browserAccount = "org-1";
    setVisibility("visible");
    window.sessionStorage.clear();
    document.cookie = "lax_account_notice=; path=/; max-age=0";
  });

  afterEach(() => {
    announce = null;
  });

  it("re-renders this tab for the new account as soon as another tab switches", () => {
    render(<AccountChangedElsewhere renderedAccountId="org-1" followedMessage={null} />);
    browserAccount = "me";
    act(() => announce?.("me"));
    expect(refresh).toHaveBeenCalledOnce();
    expect(tabNotice()).toEqual({ kind: "switched_elsewhere", accountId: "me" });
  });

  it("keeps the notice in this tab, out of the cookie the switching tab reads", () => {
    render(<AccountChangedElsewhere renderedAccountId="org-1" followedMessage={null} />);
    browserAccount = "me";
    act(() => announce?.("me"));
    expect(document.cookie).not.toContain("lax_account_notice");
  });

  it("says why once the new account's render arrives, and only then", () => {
    const view = render(
      <AccountChangedElsewhere renderedAccountId="org-1" followedMessage={null} />,
    );
    browserAccount = "me";
    act(() => announce?.("me"));
    expect(screen.queryByTestId("account-notice")).toBeNull();

    view.rerender(<AccountChangedElsewhere renderedAccountId="me" followedMessage={FOLLOWED} />);
    expect(screen.getByTestId("account-notice")).toHaveTextContent(FOLLOWED);
    expect(tabNotice()).toBeNull();
  });

  it("says why on a fresh load of the followed account too, once", () => {
    leaveTabAccountNotice({ kind: "switched_elsewhere", accountId: "me" });
    browserAccount = "me";
    const first = render(
      <AccountChangedElsewhere renderedAccountId="me" followedMessage={FOLLOWED} />,
    );
    expect(screen.getByTestId("account-notice")).toHaveTextContent(FOLLOWED);
    first.unmount();

    render(<AccountChangedElsewhere renderedAccountId="me" followedMessage={FOLLOWED} />);
    expect(screen.queryByTestId("account-notice")).toBeNull();
  });

  it("says nothing for a followed switch whose notice has expired", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
    leaveTabAccountNotice({ kind: "switched_elsewhere", accountId: "me" });
    vi.setSystemTime(new Date("2026-11-26T12:05:00Z"));
    browserAccount = "me";
    render(<AccountChangedElsewhere renderedAccountId="me" followedMessage={FOLLOWED} />);
    expect(screen.queryByTestId("account-notice")).toBeNull();
    vi.useRealTimers();
  });

  it("says nothing about a switch this tab made itself", () => {
    leaveTabAccountNotice({ kind: "chose", accountId: "me" });
    browserAccount = "me";
    render(<AccountChangedElsewhere renderedAccountId="me" followedMessage={FOLLOWED} />);
    expect(screen.queryByTestId("account-notice")).toBeNull();
    expect(tabNotice()).toEqual({ kind: "chose", accountId: "me" });
  });

  it("waits until the person comes back to a hidden tab", () => {
    render(<AccountChangedElsewhere renderedAccountId="org-1" followedMessage={null} />);
    setVisibility("hidden");
    browserAccount = "me";
    act(() => announce?.("me"));
    expect(refresh).not.toHaveBeenCalled();
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing while the browser still uses the account this page shows", () => {
    render(<AccountChangedElsewhere renderedAccountId="org-1" followedMessage={null} />);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(tabNotice()).toBeNull();
    expect(screen.queryByTestId("account-notice")).toBeNull();
  });
});
