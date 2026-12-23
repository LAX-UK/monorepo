"use client";

import { CLIENT_KIT_REVIEW_PATH } from "@/lib/kit/client-kit-review";
import { workspaceToastMobileOffset } from "@/lib/layout/bottom-chrome";
import { isAdminPath } from "@/lib/navigation/admin-path";
import { isClientAreaPath } from "@/lib/navigation/client-routes";
import { registerToaster } from "@/lib/ui/toast-bridge";
import { Toaster as LaxToaster } from "@auction/ui/lax/toaster";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Tells the toast bridge a toaster is on screen, so toasts raised earlier can appear. */
function usePresenceOnScreen(onScreen: boolean): void {
  useEffect(() => (onScreen ? registerToaster() : undefined), [onScreen]);
}

/**
 * Public pages have the cookie dock at the bottom edge: the cookie banner, and the lot page's
 * phone bid bar under it. The dock publishes its height as `--cookie-dock-height` (unset, so 0,
 * when it is empty), and a toast sits that much higher: 24px above it on desktop, and 1rem above
 * it and the docked tab bar on a phone, so a toast never covers a bid bar or a consent button.
 */
const PUBLIC_TOAST_OFFSET = {
  bottom: "calc(var(--cookie-dock-height, 0px) + 24px)",
} as const;
const PUBLIC_TOAST_MOBILE_OFFSET = {
  bottom: "calc(var(--cookie-dock-height, 0px) + var(--lax-bottom-bar-space, 0px) + 1rem)",
} as const;

const isWorkspace = (pathname: string | null) =>
  !!pathname && (isClientAreaPath(pathname) || pathname === CLIENT_KIT_REVIEW_PATH);

/**
 * The workspace clears its own phone tab bar. Public pages clear the docked tab bar and the cookie
 * dock above it (the cookie banner, the lot page's phone bid bar), on a phone and on desktop.
 */
function offsetsFor(pathname: string | null) {
  if (isWorkspace(pathname)) return { mobileOffset: workspaceToastMobileOffset(pathname ?? "") };
  return { offset: PUBLIC_TOAST_OFFSET, mobileOffset: PUBLIC_TOAST_MOBILE_OFFSET };
}

/**
 * Global toast host, fetched when the first toast is raised (see `Toaster`). Public pages and the
 * client workspace share the LAX system toast at the client density: bottom right on desktop,
 * above the bottom bar on a phone (and the cookie dock on public pages), 5s (10s with Undo) and a
 * 24px close (CSW-63). Its colours are the LAX tokens, so it follows the theme. Admin pages render the staff toaster from their own
 * shell instead, so a toast shows once.
 */
export function ToasterHost() {
  const pathname = usePathname();
  const hidden = isAdminPath(pathname);
  usePresenceOnScreen(!hidden);
  if (hidden) return null;
  return <LaxToaster density="client" {...offsetsFor(pathname)} />;
}
