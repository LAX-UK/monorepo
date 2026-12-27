import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import type { DashboardDensity } from "@/lib/preferences/density";
import type { ReactNode } from "react";
import type { ShellConfig } from "./contracts";

/** What every shell takes from its page, whichever menu it shows. */
export type ShellFrameInput = {
  density?: DashboardDensity;
  headerActionsSlot?: ReactNode;
  headerExtraSlot?: ReactNode;
  contextBanner?: ReactNode;
  banner?: ReactNode;
  topSlot?: ReactNode;
  hideEmailStatusBanner?: boolean;
  pendingSubmissionCount?: number;
  pendingArtistCount?: number;
  navCounts?: AdminNavCounts;
  /** Hide mobile bottom tab bar (wizard, checkout). */
  hideBottomTabBar?: boolean;
};

/** The menu a shell shows, which the client and the staff builders each work out. */
export type ShellMenu = Pick<ShellConfig, "role" | "nav" | "mobileNav"> &
  Partial<Pick<ShellConfig, "moreSheetNav" | "navSections" | "clientAccount" | "familyLinks">>;

/** Puts a shell's menu and the page's slots together, leaving out whatever is not set. */
export function assembleShellConfig(menu: ShellMenu, input: ShellFrameInput): ShellConfig {
  const {
    density = "normal",
    headerActionsSlot,
    headerExtraSlot,
    contextBanner,
    banner,
    topSlot,
    hideEmailStatusBanner,
    pendingSubmissionCount = 0,
    pendingArtistCount = 0,
    navCounts,
    hideBottomTabBar = false,
  } = input;
  const { role, nav, mobileNav, moreSheetNav, navSections, clientAccount, familyLinks } = menu;
  return {
    role,
    nav,
    mobileNav,
    ...(moreSheetNav && moreSheetNav.length > 0 ? { moreSheetNav } : {}),
    header: {
      ...(headerActionsSlot ? { actionsSlot: headerActionsSlot } : {}),
      ...(headerExtraSlot ? { extraSlot: headerExtraSlot } : {}),
    },
    ...(contextBanner ? { contextBanner } : {}),
    ...(banner ? { banner } : {}),
    ...(topSlot ? { topSlot } : {}),
    density,
    ...(hideEmailStatusBanner ? { hideEmailStatusBanner: true } : {}),
    ...(navSections ? { navSections } : {}),
    ...(clientAccount ? { clientAccount } : {}),
    ...(familyLinks && familyLinks.length > 0 ? { familyLinks } : {}),
    pendingSubmissionCount,
    pendingArtistCount,
    ...(navCounts ? { navCounts } : {}),
    ...(hideBottomTabBar ? { hideBottomTabBar: true } : {}),
  };
}
