import { LAX_ART_POLICY_ORDER } from "@auction/marketing-ui";
import { describe, expect, it } from "vitest";
import { artFooterAccountLinks, buildArtFooterVm } from "./art-footer.vm";

const ALL_POLICIES = LAX_ART_POLICY_ORDER;

function legalLinks() {
  const vm = buildArtFooterVm({
    crossProductLinks: [],
    linkablePolicies: ALL_POLICIES,
  });
  return vm.columns.find((column) => column.id === "legal")?.links ?? [];
}

describe("buildArtFooterVm", () => {
  it("always ends the Legal column with cookie settings", () => {
    expect(legalLinks().at(-1)).toEqual({ label: "Cookie settings", href: "#cookie-settings" });
  });

  it("orders navigation, account, products, then legal", () => {
    const vm = buildArtFooterVm({
      crossProductLinks: [
        {
          id: "bid",
          label: "lax bid",
          href: "https://bid.example/",
          current: false,
          external: true,
        },
      ],
      linkablePolicies: ALL_POLICIES,
    });
    expect(vm.columns.map((column) => column.id)).toEqual([
      "gallery",
      "services",
      "account",
      "lax-products",
      "legal",
    ]);
    expect(vm.columns[2]?.links).toEqual([
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/register" },
    ]);
  });

  it("draws the Account column as a guest's; the browser redraws it for the visitor", () => {
    const vm = buildArtFooterVm({ crossProductLinks: [], linkablePolicies: ALL_POLICIES });
    expect(vm.columns.find((column) => column.id === "account")?.links).toEqual(
      artFooterAccountLinks({ kind: "guest" }),
    );
  });

  it("fills the columns with Figma's links that have Art routes", () => {
    const vm = buildArtFooterVm({
      crossProductLinks: [],
      linkablePolicies: ALL_POLICIES,
    });
    const linksOf = (id: string) => vm.columns.find((column) => column.id === id)?.links ?? [];
    expect(vm.columns.map((column) => column.title)).toEqual([
      "Gallery",
      "Our services",
      "Account",
      "Legal",
    ]);
    expect(linksOf("gallery")).toEqual([
      { label: "Visit", href: "/visit" },
      { label: "Contact", href: "/contact" },
    ]);
    expect(linksOf("services").map((link) => link.href)).toEqual([
      "/how-to-buy",
      "/how-to-sell",
      "/for-artists",
      "/collector-hub",
      "/help",
    ]);
    expect(linksOf("legal")).toEqual([
      { label: "Legal and policies", href: "/legal" },
      { label: "Terms", href: "/legal/terms" },
      { label: "Privacy notice", href: "/legal/privacy" },
      { label: "Cookie notice", href: "/legal/cookies" },
      { label: "Cookie settings", href: "#cookie-settings" },
    ]);
  });

  it("leaves out policies that cannot be linked, such as drafts on production", () => {
    const vm = buildArtFooterVm({
      crossProductLinks: [],
      linkablePolicies: ["terms"],
    });
    const legal = vm.columns.find((column) => column.id === "legal")?.links ?? [];
    expect(legal.map((link) => link.href)).not.toContain("/legal/privacy");
    expect(legal.map((link) => link.href)).not.toContain("/legal/cookies");
    expect(legal.map((link) => link.href)).toContain("/legal/terms");
  });
});

describe("artFooterAccountLinks", () => {
  it("offers sign-in to a guest, and when the sign-in status could not be read", () => {
    const guestLinks = [
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/register" },
    ];
    expect(artFooterAccountLinks({ kind: "guest" })).toEqual(guestLinks);
    expect(artFooterAccountLinks({ kind: "unavailable" })).toEqual(guestLinks);
  });

  it("links a signed-in visitor to their account and favourites", () => {
    expect(artFooterAccountLinks({ kind: "authenticated" })).toEqual([
      { label: "Your account", href: "/account" },
      { label: "Favourites", href: "/account/favourites" },
    ]);
  });

  it("links a disabled account to its status page", () => {
    expect(artFooterAccountLinks({ kind: "disabled", accountHref: "/account/disabled" })).toEqual([
      { label: "Account status", href: "/account/disabled" },
    ]);
  });
});
