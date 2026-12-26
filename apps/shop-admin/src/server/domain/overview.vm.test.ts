import {
  type ShopStaffRole,
  capabilitiesForRole,
  capabilitiesForRoles,
  overviewKpiKeysFor,
} from "@auction/shop-domain";
import { describe, expect, it } from "vitest";
import { buildAdminNavGroups } from "./admin-nav.vm";
import { buildOverviewTiles, buildWelcomeSections, overviewNeedsAttention } from "./overview.vm";

const FEATURES = { payouts: true, thirdPartySales: true, originalSales: true, merchandise: true };

/** What the API sends a role: a count for each figure it may see. */
function kpisFor(role: ShopStaffRole) {
  return Object.fromEntries(
    overviewKpiKeysFor(capabilitiesForRoles([role])).map((key) => [key, 3]),
  );
}

function tilesFor(role: ShopStaffRole, features = FEATURES) {
  const capabilities = capabilitiesForRole(role);
  const navGroups = buildAdminNavGroups({ capabilities, features });
  return buildOverviewTiles({
    navGroups,
    kpis: kpisFor(role),
    newEnquiryCount: capabilities.includes("enquiry.read") ? 5 : null,
  }).map((tile) => tile.label);
}

describe("buildOverviewTiles", () => {
  it.each([
    [
      "shop_admin",
      [
        "To fulfil",
        "Payouts due",
        "Refunds to review",
        "Failed refunds",
        "Active holds",
        "Pending limit requests",
        "New enquiries",
      ],
    ],
    ["account_manager", ["Active holds", "Pending limit requests", "New enquiries"]],
    ["broker", ["Active holds", "New enquiries"]],
    ["operations", ["To fulfil", "New enquiries"]],
    ["finance", ["Payouts due", "Refunds to review", "Failed refunds"]],
    ["catalogue_editor", []],
  ] as const)("shows %s staff only the tiles for what they can open", (role, expected) => {
    expect(tilesFor(role)).toEqual(expected);
  });

  it("links each tile to the list it counts", () => {
    const capabilities = capabilitiesForRole("shop_admin");
    const tiles = buildOverviewTiles({
      navGroups: buildAdminNavGroups({ capabilities, features: FEATURES }),
      kpis: kpisFor("shop_admin"),
      newEnquiryCount: 5,
    });
    expect(tiles.map((tile) => tile.href)).toEqual([
      "/fulfilment",
      "/payouts?view=due",
      "/payouts?view=refund_review",
      "/orders?refund=failed",
      "/holds?view=active",
      "/requests",
      "/enquiries?view=new",
    ]);
  });

  it("adds a line for artworks where Zoho and lax disagree, in the warning tone", () => {
    const capabilities = capabilitiesForRole("shop_admin");
    const tiles = buildOverviewTiles({
      navGroups: buildAdminNavGroups({ capabilities, features: FEATURES }),
      kpis: {},
      newEnquiryCount: null,
      zohoDecisionCount: 4,
    });
    expect(tiles).toEqual([
      {
        key: "zoho-decisions",
        label: "Zoho needs a decision",
        href: "/from-zoho?tab=decisions",
        value: 4,
        tone: "warning",
      },
    ]);
  });

  it("leaves that line out for a person who cannot open From Zoho", () => {
    const capabilities = capabilitiesForRole("finance");
    const tiles = buildOverviewTiles({
      navGroups: buildAdminNavGroups({ capabilities, features: FEATURES }),
      kpis: {},
      newEnquiryCount: null,
      zohoDecisionCount: 4,
    });
    expect(tiles).toEqual([]);
  });

  it("drops a figure the API sent when its page is switched off", () => {
    const capabilities = capabilitiesForRole("shop_admin");
    const tiles = buildOverviewTiles({
      navGroups: buildAdminNavGroups({
        capabilities,
        features: { ...FEATURES, payouts: false, thirdPartySales: false },
      }),
      kpis: kpisFor("shop_admin"),
      newEnquiryCount: null,
    });
    expect(tiles.map((tile) => tile.label)).toEqual(["Failed refunds", "Pending limit requests"]);
  });

  it("never shows a figure the API withheld, even where the page is reachable", () => {
    const capabilities = capabilitiesForRole("shop_admin");
    const tiles = buildOverviewTiles({
      navGroups: buildAdminNavGroups({ capabilities, features: FEATURES }),
      kpis: {},
      newEnquiryCount: null,
    });
    expect(tiles).toEqual([]);
  });

  it("keeps a count of zero, which is a real answer", () => {
    const capabilities = capabilitiesForRole("finance");
    const [tile] = buildOverviewTiles({
      navGroups: buildAdminNavGroups({ capabilities, features: FEATURES }),
      kpis: { payoutsDueCount: 0 },
      newEnquiryCount: null,
    });
    expect(tile).toMatchObject({ label: "Payouts due", value: 0 });
  });
});

describe("failed refunds", () => {
  const tileFor = (count: number) =>
    buildOverviewTiles({
      navGroups: buildAdminNavGroups({
        capabilities: capabilitiesForRole("finance"),
        features: FEATURES,
      }),
      kpis: { failedRefundsCount: count },
      newEnquiryCount: null,
    })[0];

  it("is flagged as a warning while any refund waits for a retry", () => {
    expect(tileFor(2)).toMatchObject({ label: "Failed refunds", value: 2, tone: "warning" });
  });

  it("is calm at zero", () => {
    expect(tileFor(0)?.tone).toBeUndefined();
  });
});

describe("open editions low on stock", () => {
  const NIGHT = "11111111-1111-4111-8111-111111111111";
  const lowStockRuns = [
    { artworkId: NIGHT, title: "Night garden", onSale: 2 },
    { artworkId: "22222222-2222-4222-8222-222222222222", title: "Dune", onSale: 0 },
  ];
  const tiles = (role: ShopStaffRole) =>
    buildOverviewTiles({
      navGroups: buildAdminNavGroups({
        capabilities: capabilitiesForRole(role),
        features: FEATURES,
      }),
      kpis: { lowStockRuns },
      newEnquiryCount: null,
    });

  it("lists each run with its prints on sale, linking to its stock, kept even at none", () => {
    const [night, dune] = tiles("catalogue_editor");
    expect(night).toEqual({
      key: `low-stock-${NIGHT}`,
      label: "Night garden: prints on sale",
      value: 2,
      href: `/artworks/${NIGHT}#stock`,
      tone: "warning",
      keepWhenZero: true,
    });
    expect(dune?.value).toBe(0);
    expect(overviewNeedsAttention(tiles("catalogue_editor"))).toBe(true);
  });

  it("is not shown to staff who cannot open artworks", () => {
    expect(tiles("operations")).toEqual([]);
  });
});

describe("buildWelcomeSections", () => {
  it("lists the sections a catalogue editor can open, without the overview itself", () => {
    const sections = buildWelcomeSections(
      buildAdminNavGroups({
        capabilities: capabilitiesForRole("catalogue_editor"),
        features: FEATURES,
      }),
    );
    expect(sections.map((section) => section.title)).toEqual(["Gallery", "Shop"]);
    expect(sections[0]?.items.map((item) => item.href)).toContain("/artworks");
  });
});

describe("refunds to review", () => {
  const tileFor = (role: ShopStaffRole, count: number | undefined) =>
    buildOverviewTiles({
      navGroups: buildAdminNavGroups({
        capabilities: capabilitiesForRole(role),
        features: FEATURES,
      }),
      kpis: count === undefined ? {} : { refundsToReviewCount: count },
      newEnquiryCount: null,
    }).find((tile) => tile.key === "refunds-to-review");

  it("links to the Needs refund review view and is a warning while any wait", () => {
    expect(tileFor("finance", 3)).toEqual({
      key: "refunds-to-review",
      label: "Refunds to review",
      href: "/payouts?view=refund_review",
      value: 3,
      tone: "warning",
    });
  });

  it("is calm at zero", () => {
    expect(tileFor("finance", 0)?.tone).toBeUndefined();
  });

  it("is not shown to a role the API sent no count to", () => {
    expect(tileFor("operations", undefined)).toBeUndefined();
  });
});
