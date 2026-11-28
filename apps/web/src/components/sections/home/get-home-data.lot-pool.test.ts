import {
  buildHomeCatalogLotPool,
  pickHomeLowerStripCandidates,
} from "@/components/sections/home/get-home-data.lot-pool";
import type { HomeUrgencySection } from "@/components/sections/home/get-home-data.types";
import {
  type HeroStateVM,
  toEndingSoonLotCardVMs,
} from "@/components/sections/home/home-view-models";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const baseLot = (overrides: Partial<Lot> = {}): Lot => ({
  id: "lot-1",
  saleId: null,
  lotNumber: 1,
  title: "Test lot",
  description: null,
  medium: null,
  dimensions: null,
  images: [],
  categoryId: "c",
  auctionType: "english",
  startingPrice: "100",
  reservePrice: null,
  buyNowPrice: null,
  currentPrice: "200",
  buyerPremiumRate: "0.25",
  minBidIncrement: "10",
  dutchDecrementAmount: null,
  dutchDecrementIntervalMs: 0,
  dutchLastDecrementAt: null,
  startTime: new Date("2026-01-01T12:00:00.000Z"),
  endTime: new Date("2026-01-02T12:00:00.000Z"),
  status: "active",
  winnerId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  marketingDetails: {},
  ...overrides,
});

describe("buildHomeCatalogLotPool", () => {
  it("merges active then scheduled and dedupes by id", () => {
    const active = [baseLot({ id: "a" }), baseLot({ id: "b" })];
    const scheduled = [
      baseLot({ id: "b", status: "scheduled" }),
      baseLot({ id: "c", status: "scheduled" }),
    ];
    expect(buildHomeCatalogLotPool(active, scheduled).map((l) => l.id)).toEqual(["a", "b", "c"]);
  });

  it("excludes draft lots even when callers pass them", () => {
    const active = [baseLot({ id: "draft-1", status: "draft" })];
    const scheduled = [
      baseLot({ id: "sched-1", status: "scheduled" }),
      baseLot({ id: "draft-2", status: "draft" }),
    ];
    expect(buildHomeCatalogLotPool(active, scheduled).map((l) => l.id)).toEqual(["sched-1"]);
  });
});

describe("Editor's Picks draft regression", () => {
  it("shows scheduled only when active is empty and drafts were mistakenly included in fetch", () => {
    const activeLots: Lot[] = [];
    const scheduledLots = [
      baseLot({ id: "sched-1", status: "scheduled" }),
      baseLot({ id: "sched-2", status: "scheduled" }),
    ];
    const mistakenDrafts = [
      baseLot({ id: "draft-1", status: "draft" }),
      baseLot({ id: "draft-2", status: "draft" }),
    ];
    const pool = buildHomeCatalogLotPool([...activeLots, ...mistakenDrafts], scheduledLots);
    const urgencySection: HomeUrgencySection = { variant: "none", lots: [] };
    const picked = pickHomeLowerStripCandidates({
      pool,
      heroState: { kind: "rotator", slides: [] },
      urgencySection,
    });
    expect(picked.every((l) => l.status !== "draft")).toBe(true);
    expect(picked.map((l) => l.id)).toEqual(["sched-1", "sched-2"]);
  });
});

describe("pickHomeLowerStripCandidates", () => {
  it("keeps scheduled lots when hero is rotator and active pool is a single lot", () => {
    const active = [baseLot({ id: "active-only", status: "active" })];
    const scheduled = [
      baseLot({ id: "sched-1", status: "scheduled" }),
      baseLot({ id: "sched-2", status: "scheduled" }),
    ];
    const pool = buildHomeCatalogLotPool(active, scheduled);
    const urgencySection: HomeUrgencySection = {
      variant: "upcoming",
      lots: toEndingSoonLotCardVMs(scheduled),
    };

    const picked = pickHomeLowerStripCandidates({
      pool,
      heroState: {
        kind: "rotator",
        slides: [
          {
            id: "sale-1",
            href: "/sales/sale-1",
            title: "Sale",
            dateLabel: "Jan 2026",
            coverImageUrl: null,
            coverImageAlt: "Sale",
            modeBadge: "Online",
          },
        ],
      },
      urgencySection,
    });

    // The upcoming strip already shows sched-1 and sched-2, so they are not repeated.
    expect(picked.map((l) => l.id)).toEqual(["active-only"]);
  });

  it("repeats no lot of the live-now or upcoming strip, and falls back when nothing else is left", () => {
    const lots = [baseLot({ id: "a" }), baseLot({ id: "b" }), baseLot({ id: "c" })];
    const heroState: HeroStateVM = { kind: "rotator", slides: [] };
    const some: HomeUrgencySection = {
      variant: "liveNow",
      lots: toEndingSoonLotCardVMs([lots[0] as Lot]),
    };
    expect(
      pickHomeLowerStripCandidates({ pool: lots, heroState, urgencySection: some }).map(
        (l) => l.id,
      ),
    ).toEqual(["b", "c"]);
    const all: HomeUrgencySection = { variant: "upcoming", lots: toEndingSoonLotCardVMs(lots) };
    expect(
      pickHomeLowerStripCandidates({ pool: lots, heroState, urgencySection: all }).map((l) => l.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("relaxes ending-soon exclusions when a thin live catalogue would otherwise be empty", () => {
    const endingSoonEnd = new Date("2026-01-02T06:00:00.000Z");
    const lots = [
      baseLot({ id: "hero", endTime: endingSoonEnd, status: "active" }),
      baseLot({ id: "es-1", endTime: endingSoonEnd, status: "active" }),
      baseLot({ id: "es-2", endTime: endingSoonEnd, status: "active" }),
      baseLot({ id: "es-3", endTime: endingSoonEnd, status: "active" }),
      baseLot({ id: "es-4", endTime: endingSoonEnd, status: "active" }),
    ];
    const urgencyLots = lots.slice(1);
    const urgencySection: HomeUrgencySection = {
      variant: "endingSoon",
      lots: toEndingSoonLotCardVMs(urgencyLots),
    };

    const picked = pickHomeLowerStripCandidates({
      pool: lots,
      heroState: {
        kind: "fallbackLot",
        lot: {
          id: "hero",
          href: "/lots/hero",
          title: "Hero lot",
          artistName: "Artist",
          priceLabel: "Estimate",
          priceFormatted: "£1",
          currentBidFormatted: "£1",
          bidCountDisplay: "—",
          heroImageUrl: null,
          imageAlt: "Hero",
          auctionDateLabel: "Live",
          saleMetaLine: "Sale",
          featuredHeading: "Featured",
          lotLabel: "Lot 1",
          isAuctionLive: true,
        },
      },
      urgencySection,
    });

    expect(picked.length).toBeGreaterThan(0);
    expect(picked.map((l) => l.id)).toEqual(["es-1", "es-2", "es-3", "es-4"]);
  });

  it("excludes ending-soon urgency lots when enough catalogue depth remains", () => {
    const farEnd = new Date("2026-01-10T12:00:00.000Z");
    const soonEnd = new Date("2026-01-02T06:00:00.000Z");
    const endingSoonLots = [
      baseLot({ id: "es-1", endTime: soonEnd, status: "active" }),
      baseLot({ id: "es-2", endTime: soonEnd, status: "active" }),
    ];
    const remainder = [
      baseLot({ id: "pick-1", endTime: farEnd, status: "active" }),
      baseLot({ id: "pick-2", endTime: farEnd, status: "active" }),
    ];
    const pool = [...endingSoonLots, ...remainder];
    const urgencySection: HomeUrgencySection = {
      variant: "endingSoon",
      lots: toEndingSoonLotCardVMs(endingSoonLots),
    };

    const picked = pickHomeLowerStripCandidates({
      pool,
      heroState: { kind: "rotator", slides: [] },
      urgencySection,
    });

    expect(picked.map((l) => l.id)).toEqual(["pick-1", "pick-2"]);
  });

  it("excludes fallbackLot hero lot from candidates", () => {
    const lots = [
      baseLot({ id: "hero", status: "active" }),
      baseLot({ id: "other", status: "active" }),
    ];
    const picked = pickHomeLowerStripCandidates({
      pool: lots,
      heroState: {
        kind: "fallbackLot",
        lot: {
          id: "hero",
          href: "/lots/hero",
          title: "Hero lot",
          artistName: "Artist",
          priceLabel: "Estimate",
          priceFormatted: "£1",
          currentBidFormatted: "£1",
          bidCountDisplay: "—",
          heroImageUrl: null,
          imageAlt: "Hero",
          auctionDateLabel: "Live",
          saleMetaLine: "Sale",
          featuredHeading: "Featured",
          lotLabel: "Lot 1",
          isAuctionLive: true,
        },
      },
      urgencySection: { variant: "none", lots: [] },
    });

    expect(picked.map((l) => l.id)).toEqual(["other"]);
  });
});

describe("the home pool with lots run on ATG", () => {
  const atgDraft = (overrides: Partial<Lot> = {}) =>
    baseLot({
      status: "draft",
      atgSaleState: "live",
      atgClosed: false,
      startTime: new Date("2020-01-01T00:00:00.000Z"),
      ...overrides,
    });

  it("fills the strips from draft lots of an ATG-run sale, read by their ATG state", () => {
    const pool = buildHomeCatalogLotPool(
      [atgDraft({ id: "atg-1" }), atgDraft({ id: "atg-2" })],
      [atgDraft({ id: "atg-3", startTime: new Date("2999-01-01T00:00:00.000Z") })],
    );
    expect(pool.map((l) => [l.id, l.status])).toEqual([
      ["atg-1", "active"],
      ["atg-2", "active"],
      ["atg-3", "scheduled"],
    ]);
    const picked = pickHomeLowerStripCandidates({
      pool,
      heroState: { kind: "rotator", slides: [] },
      urgencySection: { variant: "none", lots: [] },
    });
    expect(picked).toHaveLength(3);
  });

  it("leaves out lots ATG has closed or ended", () => {
    const pool = buildHomeCatalogLotPool(
      [
        atgDraft({ id: "closed", atgClosed: true }),
        atgDraft({ id: "ended", atgSaleState: "ended", atgClosed: true, atgSold: true }),
        atgDraft({ id: "open" }),
      ],
      [],
    );
    expect(pool.map((l) => l.id)).toEqual(["open"]);
  });

  it("still leaves out plain drafts that no ATG sale owns", () => {
    expect(buildHomeCatalogLotPool([baseLot({ id: "d", status: "draft" })], [])).toEqual([]);
  });
});
