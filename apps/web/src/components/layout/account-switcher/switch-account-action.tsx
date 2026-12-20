"use client";

import { BusyButton } from "@auction/ui/lax/busy-button";
import { ChevronDown } from "lucide-react";
import { useAccountChrome } from "./account-chrome-context";
import { AccountSwitcherPopover } from "./account-switcher-popover";

type Props = {
  /** Where switching lands: the page the person tried to open. */
  destination: string;
  /** `primary` when switching is the way on; `secondary` beside "Back to Home". */
  emphasis: "primary" | "secondary";
};

/**
 * "Switch account" on an access page, for someone with more than one account; switching takes
 * them back to the page they tried to open. Renders nothing for someone with one account.
 */
export function SwitchAccountAction({ destination, emphasis }: Props) {
  const switcher = useAccountChrome()?.switcher ?? null;
  if (!switcher) return null;
  return (
    <AccountSwitcherPopover
      switcher={switcher}
      align="center"
      destination={destination}
      trigger={(pendingId) => (
        <BusyButton
          variant={emphasis === "primary" ? "primary" : "secondary"}
          busy={pendingId !== null}
          data-testid="no-access-switch"
        >
          Switch account
          <ChevronDown strokeWidth={1.75} aria-hidden />
        </BusyButton>
      )}
    />
  );
}

/** Whether the person has another account to switch to. */
export function useHasOtherAccounts(): boolean {
  return (useAccountChrome()?.switcher ?? null) !== null;
}
