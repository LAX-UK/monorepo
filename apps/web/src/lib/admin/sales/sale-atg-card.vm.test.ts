import type { SaleStaffRead, SaleStaffStateFacts } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { buildSaleAtgCard } from "./sale-atg-card.vm";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const LINK = "https://auctions.example/sale/modern-prints";
const TAB = "/admin/sales/s1/atg";

const stored = {
  status: "draft" as const,
  startTimeIso: "2026-12-01T10:00:00.000Z",
  endTimeIso: "2026-12-13T19:00:00.000Z",
};

const owned = (patch: Partial<SaleStaffStateFacts> = {}): SaleStaffStateFacts =>
  ({
    status: "draft",
    startTime: stored.startTimeIso,
    endTime: stored.endTimeIso,
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgLinked: true,
    atgRemoteStatus: "published",
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgSoldLotCount: 0,
    atgPublishedAt: "2026-11-20T10:00:00.000Z",
    atgLastPolledAt: "2026-12-12T09:58:00.000Z",
    ...patch,
  }) as SaleStaffStateFacts;

function card(
  facts: SaleStaffStateFacts,
  over: { auctionType?: "Timed" | "Live" | null; link?: string | null } = {},
) {
  const staff: SaleStaffRead = { state: facts, atgAuctionType: over.auctionType ?? "Timed" };
  return buildSaleAtgCard({
    saleId: "s1",
    staff,
    stored,
    publicUrl: over.link === undefined ? LINK : over.link,
    now: NOW,
  });
}

const rowsOf = (model: ReturnType<typeof card>) =>
  Object.fromEntries((model?.rows ?? []).map((r) => [r.label, r.value]));

describe("the ATG card", () => {
  it("is for sales that run on ATG or are linked to it, and no other", () => {
    expect(
      card({
        status: "draft",
        startTime: stored.startTimeIso,
        endTime: stored.endTimeIso,
        atgSyncEnabled: true,
      }),
    ).toBeNull();
    expect(
      card({
        status: "active",
        startTime: stored.startTimeIso,
        endTime: stored.endTimeIso,
        atgSyncEnabled: true,
      }),
    ).toBeNull();
  });

  describe("live", () => {
    const model = card(owned());

    it("names the state, the lots, the first lot's end and the last check", () => {
      expect(model?.title).toBe("This sale runs on ATG");
      expect(model?.status.label).toBe("Live");
      expect(rowsOf(model)).toEqual({
        "Lots on ATG": "265",
        "First lot ends": "Sun 13 Dec, 19:00 GMT",
        "Last checked": "Sat 12 Dec, 09:58 GMT",
      });
    });

    it("says where bidding happens and carries the actions' facts", () => {
      expect(model).not.toHaveProperty("note");
      expect(model?.atg).toMatchObject({ checkable: true, closable: false, openLots: 265 });
      expect(model?.publicUrl).toBe(LINK);
      expect(model?.atgTabHref).toBe(TAB);
    });

    it("says Ends for a live auction rather than a timed one", () => {
      expect(rowsOf(card(owned(), { auctionType: "Live" }))).toHaveProperty("Ends");
    });

    it("warns when the last check is late, and when ATG sync failed", () => {
      const late = card(
        owned({ atgLastPolledAt: "2026-12-12T09:30:00.000Z", atgHasSyncError: true }),
      );
      const checked = late?.rows.find((r) => r.id === "checked");
      expect(checked).toMatchObject({ tone: "warning", value: "Sat 12 Dec, 09:30 GMT" });
      expect(late?.rows.find((r) => r.id === "sync")).toMatchObject({
        value: "ATG sync error",
        tone: "danger",
        href: TAB,
      });
    });

    it("leaves the public link out until staff have entered it", () => {
      expect(card(owned(), { link: null })?.publicUrl).toBeNull();
    });
  });

  describe("upcoming", () => {
    it("names the start", () => {
      const model = card(owned({ startTime: "2026-12-14T10:00:00.000Z" }), { auctionType: "Live" });
      expect(model?.status.label).toBe("Upcoming");
      expect(rowsOf(model)).toHaveProperty("Starts", "Mon 14 Dec, 10:00 GMT");
    });
  });

  describe("closing", () => {
    it("counts the lots that have ended", () => {
      const model = card(
        owned({
          endTime: "2026-12-12T09:00:00.000Z",
          atgEndedLotCount: 120,
          atgBiddingClosed: false,
        }),
      );
      expect(model?.status.label).toBe("Closing");
      expect(rowsOf(model)["Lots ended"]).toBe("120 of 265");
      expect(rowsOf(model)["First lot ended"]).toBe("Sat 12 Dec, 09:00 GMT");
    });
  });

  describe("bidding closed", () => {
    const model = card(
      owned({ endTime: "2026-12-12T09:00:00.000Z", atgEndedLotCount: 265, atgBiddingClosed: true }),
    );

    it("points to closing it on ATG, linking to the ATG tab", () => {
      expect(model?.status.label).toBe("Bidding closed");
      expect(model?.rows.find((r) => r.id === "next")).toMatchObject({
        value: "Close it on ATG",
        href: TAB,
      });
      expect(model?.atg?.closable).toBe(true);
    });

    it("says so when no lots were sent", () => {
      const none = card(owned({ endTime: "2026-12-12T09:00:00.000Z", atgLotCount: 0 }));
      expect(none?.rows.find((r) => r.id === "lots")).toMatchObject({
        value: "No lots sent",
        tone: "warning",
      });
    });
  });

  describe("changed on ATG", () => {
    it("says what changed, the last state and the last check", () => {
      const model = card(
        owned({ atgRemotePublished: false, atgRemoteCheckedAt: "2026-12-12T09:58:00.000Z" }),
      );
      expect(model?.status.label).toBe("Changed on ATG");
      expect(rowsOf(model)).toEqual({
        "What changed": "ATG no longer shows this auction as published.",
        "Last state": "Live, 265 lots",
        "Last checked": "Sat 12 Dec, 09:58 GMT",
      });
      expect(model?.atg?.closable).toBe(true);
    });

    it("says when ATG no longer has the auction", () => {
      const model = card(owned({ atgRemoteMissingAt: "2026-12-12T09:58:00.000Z" }));
      expect(rowsOf(model)["What changed"]).toBe("ATG no longer has this auction.");
    });
  });

  describe("not confirmed", () => {
    it("gives the last known state and when it was last checked", () => {
      const model = card(owned({ atgLastPolledAt: "2026-12-12T08:00:00.000Z" }));
      expect(model?.status.label).toBe("Not confirmed");
      // The lots have their own row here, so the last state is the phase alone.
      expect(rowsOf(model)["Last state"]).toBe("Live");
      expect(model?.rows.find((r) => r.id === "checked")).toMatchObject({
        value: "Sat 12 Dec, 08:00 GMT",
        tone: "warning",
      });
    });
  });

  describe("ended", () => {
    const model = card(
      owned({
        atgRemoteStatus: "closed",
        atgClosedAt: "2026-12-11T10:00:00.000Z",
        atgSoldLotCount: 212,
        atgLastPolledAt: "2026-12-12T09:58:00.000Z",
      }),
    );

    it("reads sold of total, to settle by hand, with no live note", () => {
      expect(model?.status.label).toBe("Ended");
      expect(rowsOf(model)["Sold on ATG"]).toBe("212 of 265 · settle by hand");
      expect(model?.atg).toMatchObject({ closable: false, checkable: true });
    });
  });

  describe("ATG dates differ", () => {
    it("shows what ATG holds while it differs from the sale's own", () => {
      const model = card(
        owned({
          atgRemoteStartsAt: "2026-12-01T10:00:00.000Z",
          atgRemoteEndsAt: "2026-12-13T20:00:00.000Z",
        }),
      );
      expect(model?.rows.find((r) => r.id === "dates")).toEqual({
        id: "dates",
        label: "ATG dates differ",
        value: "Tue 1 Dec, 10:00 GMT to Sun 13 Dec, 20:00 GMT",
        tone: "warning",
      });
    });

    it("says nothing when the dates match or have not been read", () => {
      expect(card(owned())?.rows.some((r) => r.id === "dates")).toBe(false);
      expect(
        card(
          owned({ atgRemoteStartsAt: stored.startTimeIso, atgRemoteEndsAt: stored.endTimeIso }),
        )?.rows.some((r) => r.id === "dates"),
      ).toBe(false);
    });
  });

  describe("sync off", () => {
    it("says so, and never judges the age of the check", () => {
      const model = card(
        owned({ atgSyncEnabled: false, atgLastPolledAt: "2026-12-10T08:00:00.000Z" }),
      );
      expect(model?.status.label).toBe("Live");
      expect(model?.rows.find((r) => r.id === "sync")?.value).toBe("ATG sync is off here");
      expect(model?.atg?.checkable).toBe(false);
    });
  });

  describe("linked, not on ATG yet", () => {
    const linked = (patch: Partial<SaleStaffStateFacts>) =>
      card({
        status: "draft",
        startTime: stored.startTimeIso,
        endTime: stored.endTimeIso,
        atgSyncEnabled: true,
        atgLinked: true,
        atgRemoteStatus: "pending",
        ...patch,
      } as SaleStaffStateFacts);

    it("names a failed send in danger text, linking to the ATG tab", () => {
      const model = linked({ atgHasSyncError: true });
      expect(model?.title).toBe("This sale is linked to ATG");
      expect(model?.rows[0]).toMatchObject({
        value: "Sending to ATG failed",
        tone: "danger",
        href: TAB,
      });
      expect(model?.atg).toBeNull();
    });

    it("has no page on LAX Auctions to open until the auction is published", () => {
      expect(linked({})?.publicUrl).toBeNull();
    });

    it("names the step it is at otherwise", () => {
      expect(linked({})?.rows[0]?.value).toBe("Not sent to ATG yet");
      expect(linked({ atgRemoteStatus: "created" })?.rows[0]?.value).toBe(
        "Draft on ATG, waiting for ATG approval",
      );
    });
  });
});
