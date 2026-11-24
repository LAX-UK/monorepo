"use client";

import { CLIENT_KIT_REVIEW_PATH } from "@/lib/kit/client-kit-review";
import { workspaceToastMobileOffset } from "@/lib/layout/bottom-chrome";
import { isAdminPath } from "@/lib/navigation/admin-path";
import { isClientAreaPath } from "@/lib/navigation/client-routes";
import { registerToaster } from "@/lib/ui/toast-bridge";
import { BOTTOM_BAR_TOAST_MOBILE_OFFSET } from "@auction/marketing-ui/bottom-bar/bottom-toast-offset";
import { Toaster as LaxToaster } from "@auction/ui/lax/toaster";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Tells the toast bridge a toaster is on screen, so toasts raised earlier can appear. */
function usePresenceOnScreen(onScreen: boolean): void {
  useEffect(() => (onScreen ? registerToaster() : undefined), [onScreen]);
}

/** A phone toast clears the workspace's tab bar there, and the public pages' docked bar elsewhere. */
function mobileOffsetFor(pathname: string | null) {
  if (pathname && (isClientAreaPath(pathname) || pathname === CLIENT_KIT_REVIEW_PATH)) {
    return workspaceToastMobileOffset(pathname);
  }
  return BOTTOM_BAR_TOAST_MOBILE_OFFSET;
}

/**
 * Global toast host, fetched when the first toast is raised (see `Toaster`). Public pages and the
 * client workspace share the LAX system toast at the client density: bottom right on desktop,
 * above the bottom bar on a phone, 5s (10s with Undo) and a 24px close (CSW-63). Its colours
 * are the LAX tokens, so it follows the theme. Admin pages render the staff toaster from their own
 * shell instead, so a toast shows once.
 */
export function ToasterHost() {
  const pathname = usePathname();
  const hidden = isAdminPath(pathname);
  usePresenceOnScreen(!hidden);
  if (hidden) return null;
  return <LaxToaster density="client" mobileOffset={mobileOffsetFor(pathname)} />;
}
