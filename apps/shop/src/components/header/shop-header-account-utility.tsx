"use client";

import { ShopAccountStatus } from "@/components/header/shop-account-status";
import { SHOP_ORDERS_HREF } from "@/lib/account/shop-account-routes";
import { laxAccountUrl } from "@/lib/lax-account-url";
import { shopStorefrontLoginHref } from "@/lib/shop-viewer-state";
import type { AccountChromeState } from "@auction/lax-ecosystem";
import { MarketingAccountEntry, type MarketingHeaderTone } from "@auction/marketing-ui";
import { usePathname } from "next/navigation";

/** Shop's own page in the shared account menu; LAX Account and Sign out follow it. */
const SHOP_ACCOUNT_ITEMS = [{ href: SHOP_ORDERS_HREF, label: "Your orders" }] as const;

type ShopHeaderAccountUtilityProps = {
  account: AccountChromeState;
  headerTone?: MarketingHeaderTone;
  /** A dot on the entry while an order needs the person. */
  attention?: boolean;
  onNavigate?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Shop's account control in the header row: "Account" with the guest menu when signed out, the
 * avatar and first name when signed in. A disabled or unavailable account shows its status.
 */
export function ShopHeaderAccountUtility({
  account,
  headerTone = "on-light",
  attention = false,
  onNavigate,
  open,
  onOpenChange,
}: ShopHeaderAccountUtilityProps) {
  const pathname = usePathname();
  const control = {
    ...(open !== undefined ? { open } : {}),
    ...(onOpenChange ? { onOpenChange } : {}),
  };
  switch (account.kind) {
    case "authenticated":
      return (
        <MarketingAccountEntry
          viewer={{ displayName: account.displayName, email: account.email }}
          signInHref="/login"
          createAccountHref="/register"
          attention={attention}
          headerTone={headerTone}
          menu={{
            items: SHOP_ACCOUNT_ITEMS,
            laxAccountHref: laxAccountUrl(),
            logoutHref: account.logoutHref,
            ...(onNavigate ? { onNavigate } : {}),
          }}
          {...control}
        />
      );
    case "disabled":
      return (
        <ShopAccountStatus
          kind="disabled"
          detailMessage={account.message}
          {...(account.accountHref ? { accountHref: account.accountHref } : {})}
          {...(onNavigate ? { onNavigate } : {})}
        />
      );
    case "unavailable":
      return (
        <ShopAccountStatus
          kind="unavailable"
          detailMessage={account.message}
          {...(onNavigate ? { onNavigate } : {})}
        />
      );
    default:
      return (
        <MarketingAccountEntry
          viewer={null}
          signInHref={shopStorefrontLoginHref(pathname || "/")}
          createAccountHref={account.registerHref}
          headerTone={headerTone}
          {...control}
        />
      );
  }
}
