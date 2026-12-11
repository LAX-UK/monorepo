import { describe, expect, it } from "vitest";
import { buildClientShellConfig } from "./build-client-shell-config";
import { isNavGroup } from "./contracts";

describe("buildClientShellConfig", () => {
  it("builds flat nav for client role", () => {
    const config = buildClientShellConfig();
    expect(config.role).toBe("client");
    expect(config.nav.every((e) => !isNavGroup(e))).toBe(true);
    expect(config.mobileNav.length).toBeGreaterThan(0);
  });

  it("maps shell slots onto config", () => {
    const config = buildClientShellConfig({
      headerActionsSlot: <span>Actions</span>,
      headerExtraSlot: <span>Extra</span>,
      contextBanner: <span>Banner</span>,
      topSlot: <span>Top</span>,
    });
    expect(config.header.actionsSlot).toBeTruthy();
    expect(config.header.extraSlot).toBeTruthy();
    expect(config.contextBanner).toBeTruthy();
    expect(config.topSlot).toBeTruthy();
  });

  it("leaves Sold & payouts plain for someone who sells nothing", () => {
    const config = buildClientShellConfig({
      sellerConnectNavBadge: { connectEnforced: true, connectReady: false },
    });
    const payouts = config.nav.find((item) => !isNavGroup(item) && item.id === "payouts");
    expect(payouts).toBeUndefined();
  });

  it("flags Sold & payouts when payout setup is required but unfinished", () => {
    const config = buildClientShellConfig({
      clientNavScope: { context: { kind: "personal" }, hasSubmissions: true },
      sellerConnectNavBadge: { connectEnforced: true, connectReady: false },
    });
    const all = [...config.nav, ...(config.moreSheetNav ?? [])];
    const payouts = all.find((item) => !isNavGroup(item) && item.id === "payouts");
    expect(payouts && !isNavGroup(payouts) && payouts.badge).toBe(1);
    expect(payouts && !isNavGroup(payouts) && payouts.badgeTone).toBe("warning");
  });

  it("splits client more sheet nav from bottom tabs", () => {
    const config = buildClientShellConfig({});
    expect(config.mobileNav.map((t) => t.id)).toEqual([
      "bids",
      "purchases",
      "watchlist",
      "notifications",
      "more",
    ]);
    const tabIds = new Set(config.mobileNav.map((t) => t.id));
    if (config.moreSheetNav) {
      for (const entry of config.moreSheetNav) {
        if (!isNavGroup(entry)) {
          expect(tabIds.has(entry.id)).toBe(false);
        }
      }
    }
  });
});
