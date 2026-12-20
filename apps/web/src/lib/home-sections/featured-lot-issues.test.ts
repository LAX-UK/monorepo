import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { hangLotPhoto } from "@/lib/hang/hang-lot";
import {
  type FeaturedLotIssue,
  featuredIssueLine,
  featuredLotIssues,
  featuredSaleLineText,
} from "@/lib/home-sections/featured-lot-issues";
import { isPreviewableLot } from "@/lib/home-sections/previewable-lot";
import type { Lot, LotStatus, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const live = hangSale({ id: "s", status: "active" });
const lot = (id: string, over: Partial<Lot> = {}) =>
  hangLot({ id, saleId: "s", images: [`/${id}.jpg`], ...over });

const issuesOf = (sale: Sale, lots: Lot[], featured: string[], options = {}) =>
  featuredLotIssues(sale, lots, featured, options).lots.map((check) => check.issues);

describe("featuredLotIssues", () => {
  it("reports nothing for lots that can show", () => {
    const lots = [lot("a"), lot("b")];
    const report = featuredLotIssues(live, lots, ["a", "b"]);
    expect(report.lots).toEqual([
      { lotId: "a", rank: 1, issues: [] },
      { lotId: "b", rank: 2, issues: [] },
    ]);
    expect(report.saleLine).toBeNull();
  });

  it.each<[string, Lot | null, FeaturedLotIssue[]]>([
    ["a lot that left the sale", null, ["notInSale"]],
    ["a withdrawn lot", lot("x", { status: "cancelled" }), ["withdrawn"]],
    ["a voided lot", lot("x", { status: "voided" }), ["withdrawn"]],
    ["a closed lot in a live sale", lot("x", { status: "ended" }), ["closed"]],
    ["an unpublished lot", lot("x", { status: "draft" }), ["notPublished"]],
    ["a lot with no photo", lot("x", { images: [] }), ["noPhoto"]],
  ])("flags %s", (_name, featured, expected) => {
    const lots = featured ? [lot("a"), featured] : [lot("a")];
    expect(issuesOf(live, lots, ["x"])).toEqual([expected]);
  });

  it("lists two issues of one lot in the order of the table", () => {
    const both = lot("x", { status: "draft", images: [] });
    expect(issuesOf(live, [both], ["x"])).toEqual([["notPublished", "noPhoto"]]);
  });

  it("flags a lot the home page does not read only when told which lots those are", () => {
    const lots = [lot("a"), lot("b")];
    expect(issuesOf(live, lots, ["a", "b"])).toEqual([[], []]);
    expect(issuesOf(live, lots, ["a", "b"], { unreadLotIds: new Set(["b"]) })).toEqual([
      [],
      ["notRead"],
    ]);
  });

  it("treats every lot of a sale that is not public as not published", () => {
    const draft = hangSale({ id: "s", status: "draft" });
    expect(issuesOf(draft, [lot("a"), lot("b")], ["a", "b"])).toEqual([
      ["notPublished"],
      ["notPublished"],
    ]);
  });

  it("treats a test sale as not public", () => {
    const test = hangSale({ id: "s", status: "active", isTest: true });
    expect(issuesOf(test, [lot("a")], ["a"])).toEqual([["notPublished"]]);
  });

  it("reports only lots that left an ended sale", () => {
    const ended = hangSale({ id: "s", status: "ended" });
    const lots = [lot("a", { status: "ended" }), lot("b", { images: [] })];
    const report = featuredLotIssues(ended, lots, ["a", "b", "gone"]);
    expect(report.lots.map((check) => check.issues)).toEqual([[], [], ["notInSale"]]);
    expect(report.saleLine).toBeNull();
  });

  describe("sale line", () => {
    const line = (sale: Sale, lots: Lot[], featured: string[]) =>
      featuredLotIssues(sale, lots, featured).saleLine;

    it("says so when nothing is featured", () => {
      expect(line(live, [lot("a")], [])).toEqual({ kind: "nothingFeatured" });
    });

    it("says so when exactly one featured lot can hang", () => {
      const lots = [lot("a"), lot("b", { images: [] })];
      expect(line(live, lots, ["a", "b"])).toEqual({ kind: "oneCanHang" });
    });

    it("says the catalogue is not public while the sale is a draft", () => {
      const draft = hangSale({ id: "s", status: "draft" });
      const lots = [lot("a", { status: "draft" }), lot("b", { status: "draft" })];
      expect(line(draft, lots, ["a", "b"])).toEqual({ kind: "catalogueNotPublic" });
    });

    it("counts the rows with any issue, not the issues", () => {
      const lots = [
        lot("a"),
        lot("d"),
        lot("b", { status: "draft", images: [] }),
        lot("c", { images: [] }),
      ];
      expect(line(live, lots, ["a", "d", "b", "c", "gone"])).toEqual({
        kind: "lotsCannotShow",
        count: 3,
      });
    });

    it("gives the first match in the order nothing, one lot, catalogue, issues", () => {
      const draft = hangSale({ id: "s", status: "draft" });
      expect(line(draft, [], [])).toEqual({ kind: "nothingFeatured" });
      expect(line(live, [lot("a"), lot("b", { images: [] })], ["a", "b"])).toEqual({
        kind: "oneCanHang",
      });
      const issues = [lot("a"), lot("b"), lot("c", { images: [] })];
      expect(line(live, issues, ["a", "b", "c"])).toEqual({ kind: "lotsCannotShow", count: 1 });
    });

    it("is silent when every featured lot can show", () => {
      expect(line(live, [lot("a"), lot("b")], ["a", "b"])).toBeNull();
    });
  });

  describe("parity with the home page's predicate", () => {
    const statuses: LotStatus[] = ["draft", "scheduled", "active", "ended", "cancelled", "voided"];
    const sales = [
      hangSale({ id: "s", status: "active" }),
      hangSale({ id: "s", status: "scheduled" }),
      hangSale({ id: "s", status: "draft" }),
      hangSale({ id: "s", status: "cancelled" }),
      hangSale({ id: "s", status: "active", isTest: true }),
      hangSale({
        id: "s",
        status: "draft",
        sellingPlatform: "atg",
        atgDistribution: "public_marketplace",
      }),
    ];

    for (const sale of sales) {
      for (const status of statuses) {
        for (const images of [[], ["/p.jpg"]]) {
          const label = `${sale.status}${sale.isTest ? " test" : ""}${sale.sellingPlatform ? " atg" : ""} sale, ${status} lot, ${images.length} photos`;
          it(`has no issue exactly when a card may preview it: ${label}`, () => {
            const subject = lot("x", { status, images });
            const [issues] = issuesOf(sale, [subject], ["x"]);
            expect(issues?.length === 0).toBe(isPreviewableLot(subject, sale));
          });
        }
      }
    }
  });

  describe("parity with the wall's predicate", () => {
    const statuses: LotStatus[] = ["draft", "scheduled", "active", "ended", "cancelled", "voided"];
    for (const status of statuses) {
      for (const images of [[], ["/p.jpg"]]) {
        it(`counts a ${status} lot with ${images.length} photos as hangable exactly when hangLotPhoto draws it`, () => {
          const subject = lot("x", { status, images });
          const other = lot("y");
          const { saleLine } = featuredLotIssues(live, [subject, other], ["x", "y"]);
          const subjectHangs = hangLotPhoto(subject) !== null;
          // `y` always hangs, so "one can hang" means `x` does not.
          expect(saleLine?.kind === "oneCanHang").toBe(!subjectHangs);
        });
      }
    }
  });

  it("words every issue and sale line", () => {
    expect(featuredIssueLine("noPhoto")).toBe("No photo. Add one so it can show.");
    expect(featuredIssueLine("notInSale")).toBe("No longer in this sale.");
    expect(featuredIssueLine("withdrawn")).toBe("Withdrawn. It will not show on the home page.");
    expect(featuredIssueLine("closed")).toBe(
      "Closed. Only the cover and the wall can still show it.",
    );
    expect(featuredIssueLine("notPublished")).toBe("Not published yet. It will show once it is.");
    expect(featuredIssueLine("notRead")).toBe(
      "Too far down the catalogue for the home page to reach.",
    );
    expect(featuredSaleLineText({ kind: "lotsCannotShow", count: 3 })).toBe(
      "3 featured lots cannot show on the home page. They stay on your list; the page skips them.",
    );
    expect(featuredSaleLineText({ kind: "lotsCannotShow", count: 1 })).toBe(
      "1 featured lot cannot show on the home page. It stays on your list; the page skips it.",
    );
    expect(featuredSaleLineText({ kind: "oneCanHang" })).toBe(
      "Only 1 featured lot can hang. The wall uses the top lots by bid until 2 or more can.",
    );
    expect(featuredSaleLineText({ kind: "catalogueNotPublic" })).toBe(
      "The catalogue is not public yet, so none of this sale's lots show on the home page.",
    );
  });
});
