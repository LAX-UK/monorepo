import {
  ARTWORK_LISTING_SKIP,
  ARTWORK_WRITEBACK_SKIP,
  GROUP_MIRROR_SKIP,
  ORDER_MIRROR_SKIP,
  ZOHO_ARTWORK_LISTING_CONSUMER,
} from "@auction/types";
import { describe, expect, it } from "vitest";
import type { MirrorDelivery } from "../ports/zoho-mirror.ports.js";
import { deriveZohoMirrorState, namedSkipReasons } from "./derive-zoho-mirror-state.js";

let nextEvent = 1;
const at = (minutes: number) => new Date(Date.UTC(2026, 10, 14, 16, minutes));

function delivery(
  status: MirrorDelivery["status"],
  extra: Partial<MirrorDelivery> = {},
): MirrorDelivery {
  return {
    consumer: "zoho_fulfilment",
    eventId: nextEvent++,
    eventType: "shop.order.paid",
    status,
    attempts: 1,
    nextRetryAt: null,
    providerReference: null,
    lastError: null,
    updatedAt: at(nextEvent),
    ...extra,
  };
}
const skipped = (reason: string, extra: Partial<MirrorDelivery> = {}) =>
  delivery("skipped", { lastError: reason, ...extra });
const DISPATCHED = { eventType: "shop.fulfilment.status_changed" };
const SWAPPED = { eventType: "shop.print.swapped" };
const STATUS = { eventType: "artwork_register.offer_changed" };
const STOCK_CODE = { eventType: "artwork_register.stock_code_assigned" };
/** The LAX listing's delivery of the same register event the Status writeback hears. */
const LISTING = { consumer: ZOHO_ARTWORK_LISTING_CONSUMER, eventType: STATUS.eventType };
const LAX_ART_LISTING = {
  consumer: ZOHO_ARTWORK_LISTING_CONSUMER,
  eventType: "shop.artwork.updated",
};

describe("deriveZohoMirrorState", () => {
  it("is not applicable, and says nothing was sent, when the ledger has no delivery", () => {
    expect(deriveZohoMirrorState("order", [])).toMatchObject({
      state: "not_applicable",
      notApplicableReason: "not_sent_yet",
      lastAttemptAt: null,
    });
  });

  it("is mirrored when the newest delivery succeeded, with its time and Zoho reference", () => {
    const sent = delivery("succeeded", { providerReference: "Order:LAX-S-10482", attempts: 2 });
    expect(deriveZohoMirrorState("order", [delivery("succeeded"), sent])).toEqual({
      state: "mirrored",
      notApplicableReason: null,
      mode: "live",
      lastAttemptAt: sent.updatedAt.toISOString(),
      nextRetryAt: null,
      attempts: 2,
      providerReference: "Order:LAX-S-10482",
      error: null,
    });
  });

  it("keeps the reference of the last send that named one when a later skip found nothing to write", () => {
    const state = deriveZohoMirrorState("order", [
      delivery("succeeded", { providerReference: "Order:LAX-S-1" }),
      skipped("order_already_in_sync"),
    ]);
    expect(state).toMatchObject({ state: "mirrored", providerReference: "Order:LAX-S-1" });
  });

  it.each(["pending", "processing", "retryable"] as const)(
    "is pending while a delivery is %s",
    (status) => {
      const waiting = delivery(status, { attempts: 2, nextRetryAt: at(10) });
      expect(deriveZohoMirrorState("order", [waiting])).toMatchObject({
        state: "pending",
        attempts: 2,
        nextRetryAt: at(10).toISOString(),
        error: null,
      });
    },
  );

  it("is failed, with the redacted reason, when a delivery dead-lettered", () => {
    const dead = delivery("dead_lettered", {
      attempts: 5,
      lastError: "Zoho refused: INVALID_DATA",
    });
    expect(deriveZohoMirrorState("order", [dead])).toMatchObject({
      state: "failed",
      attempts: 5,
      error: "Zoho refused: INVALID_DATA",
    });
  });

  it("keeps showing failed while a later delivery for the record is still unfinished", () => {
    const state = deriveZohoMirrorState("order", [
      delivery("dead_lettered", { lastError: "boom" }),
      delivery("pending"),
    ]);
    expect(state).toMatchObject({ state: "failed", error: "boom" });
  });

  it("stops showing failed once a later delivery succeeded", () => {
    expect(
      deriveZohoMirrorState("order", [delivery("dead_lettered"), delivery("succeeded")]).state,
    ).toBe("mirrored");
  });

  it("counts a later skip because Zoho already holds the data as superseding a failure", () => {
    expect(
      deriveZohoMirrorState("order", [delivery("dead_lettered"), skipped("order_already_in_sync")])
        .state,
    ).toBe("mirrored");
  });

  it("counts an order whose prints could not be mirrored as failed, with no error text", () => {
    expect(deriveZohoMirrorState("order", [skipped("order_prints_not_mirrored")])).toMatchObject({
      state: "failed",
      error: null,
    });
  });

  it("is a dry run when the newest delivery was skipped as one", () => {
    expect(
      deriveZohoMirrorState("order", [delivery("succeeded"), skipped("dry_run")]),
    ).toMatchObject({ state: "dry_run", mode: "dry_run", notApplicableReason: null });
  });

  it("is not applicable for an unpaid order", () => {
    expect(deriveZohoMirrorState("order", [skipped("order_not_paid")])).toMatchObject({
      state: "not_applicable",
      notApplicableReason: "not_paid",
    });
  });

  it("is not applicable, mirroring off, when the artwork write-back is off", () => {
    expect(deriveZohoMirrorState("artwork", [skipped("writeback_off")])).toMatchObject({
      state: "not_applicable",
      notApplicableReason: "mirroring_off",
      mode: "off",
    });
  });

  it("is not applicable, nothing to mirror, for any other skip reason", () => {
    expect(deriveZohoMirrorState("order", [skipped("no_prints_on_order")])).toMatchObject({
      state: "not_applicable",
      notApplicableReason: "nothing_to_mirror",
    });
  });

  it("reads skip reasons per consumer: an artwork already in sync is mirrored, an order reason means nothing to it", () => {
    expect(deriveZohoMirrorState("artwork", [skipped("status_already_in_sync")]).state).toBe(
      "mirrored",
    );
    expect(deriveZohoMirrorState("artwork", [skipped("order_prints_not_mirrored")]).state).toBe(
      "not_applicable",
    );
  });

  describe("a failure stands until the same part of the record is put right", () => {
    it("stays failed when a paid order dead-lettered and a later dispatch step succeeded", () => {
      const dead = delivery("dead_lettered", { lastError: "print_order_not_mirrored: LAX-S-1" });
      const state = deriveZohoMirrorState("order", [
        dead,
        delivery("succeeded", { ...DISPATCHED, providerReference: "Order:LAX-S-1" }),
      ]);
      expect(state).toMatchObject({ state: "failed", error: "print_order_not_mirrored: LAX-S-1" });
    });

    it("stays failed when a later step still finds the prints not mirrored and then succeeds", () => {
      expect(
        deriveZohoMirrorState("order", [
          skipped(ORDER_MIRROR_SKIP.printsNotMirrored, DISPATCHED),
          delivery("succeeded", DISPATCHED),
        ]).state,
      ).toBe("failed");
    });

    it("is mirrored once a later event that sets the prints succeeds", () => {
      expect(
        deriveZohoMirrorState("order", [
          delivery("dead_lettered"),
          delivery("succeeded", DISPATCHED),
          delivery("succeeded", SWAPPED),
        ]).state,
      ).toBe("mirrored");
    });

    it("lets any later good delivery of the order put right a failed dispatch step", () => {
      expect(
        deriveZohoMirrorState("order", [
          delivery("dead_lettered", DISPATCHED),
          skipped(ORDER_MIRROR_SKIP.alreadyInSync, DISPATCHED),
        ]).state,
      ).toBe("mirrored");
    });

    it("reads a delivery the catalogue migration closed as superseded as nothing to send, not a failure", () => {
      const closed = skipped(GROUP_MIRROR_SKIP.supersededByZohoMaster, {
        eventType: "shop.editions.allocated",
      });
      expect(deriveZohoMirrorState("order", [closed]).state).toBe("mirrored");
      expect(deriveZohoMirrorState("order", [delivery("succeeded"), closed]).state).toBe(
        "mirrored",
      );
    });

    it("reads a group event skipped in the cut-over's shadow as nothing to send, not a dry run", () => {
      const shadowed = skipped(GROUP_MIRROR_SKIP.shadowZohoMaster, {
        eventType: "shop.editions.allocated",
      });
      expect(deriveZohoMirrorState("order", [delivery("succeeded"), shadowed]).state).toBe(
        "mirrored",
      );
    });

    it("keeps an artwork's failed stock code failed after its Status was sent", () => {
      const dead = delivery("dead_lettered", { ...STOCK_CODE, lastError: "INVALID_DATA" });
      const later = [dead, delivery("succeeded", STATUS)];
      expect(deriveZohoMirrorState("artwork", later)).toMatchObject({
        state: "failed",
        error: "INVALID_DATA",
      });
      expect(
        deriveZohoMirrorState("artwork", [...later, delivery("succeeded", STOCK_CODE)]).state,
      ).toBe("mirrored");
    });
  });

  it("is failed while a stock code edited in Zoho is left for staff, until a later stock code write", () => {
    const conflict = skipped(ARTWORK_WRITEBACK_SKIP.stockCodeConflictRaised, STOCK_CODE);
    expect(deriveZohoMirrorState("artwork", [conflict, delivery("succeeded", STATUS)]).state).toBe(
      "failed",
    );
    expect(
      deriveZohoMirrorState("artwork", [conflict, delivery("succeeded", STOCK_CODE)]).state,
    ).toBe("mirrored");
  });

  describe("a resolved stock code conflict settles the stock code part", () => {
    const WRITEBACK = { ...STOCK_CODE, consumer: "zoho_artwork_writeback" };
    const conflictAt = (minute: number) =>
      skipped(ARTWORK_WRITEBACK_SKIP.stockCodeConflictRaised, {
        ...WRITEBACK,
        updatedAt: at(minute),
      });
    const context = (resolvedAt: Date | null) =>
      ({
        mode: "live",
        listingMode: "live",
        paid: null,
        stockCodeConflictResolvedAt: resolvedAt,
      }) as const;

    // Accepting Zoho's code and keeping LAX's both resolve the conflict row; neither publishes a
    // further stock code event, so the resolution itself is what the reader goes by.
    it.each(["accepted Zoho's code", "kept LAX's code"])(
      "stops reading failed once staff have %s",
      () => {
        const sent = delivery("succeeded", {
          ...STATUS,
          consumer: "zoho_artwork_writeback",
          updatedAt: at(5),
        });
        const conflict = conflictAt(10);
        expect(deriveZohoMirrorState("artwork", [sent, conflict], context(null)).state).toBe(
          "failed",
        );
        expect(deriveZohoMirrorState("artwork", [sent, conflict], context(at(20)))).toMatchObject({
          state: "mirrored",
          mode: "live",
        });
      },
    );

    it("stays failed when the conflict was raised again after the last resolution", () => {
      const first = conflictAt(10);
      const again = conflictAt(30);
      expect(deriveZohoMirrorState("artwork", [first, again], context(at(20))).state).toBe(
        "failed",
      );
    });

    it("does not settle any other failure", () => {
      const statusConflict = skipped(ARTWORK_WRITEBACK_SKIP.statusConflictRaised, {
        ...STATUS,
        consumer: "zoho_artwork_writeback",
        updatedAt: at(10),
      });
      expect(deriveZohoMirrorState("artwork", [statusConflict], context(at(20))).state).toBe(
        "failed",
      );
    });
  });

  describe("a write-back that is off does not read as mirroring off while the listing is on", () => {
    const WRITEBACK_OFF = skipped(ARTWORK_WRITEBACK_SKIP.writebackOff, {
      ...STOCK_CODE,
      consumer: "zoho_artwork_writeback",
    });

    it("reads the listing's newest delivery behind a newer writeback_off skip", () => {
      const listed = delivery("succeeded", { ...LISTING, providerReference: "1" });
      const off = { ...WRITEBACK_OFF, eventId: listed.eventId + 1 };
      expect(
        deriveZohoMirrorState("artwork", [listed, off], {
          mode: "off",
          listingMode: "live",
          paid: null,
        }),
      ).toMatchObject({ state: "mirrored", mode: "live" });
    });

    it("reads not sent yet, in the listing's mode, when only writeback_off skips are recorded", () => {
      expect(
        deriveZohoMirrorState("artwork", [WRITEBACK_OFF], {
          mode: "off",
          listingMode: "dry_run",
          paid: null,
        }),
      ).toMatchObject({
        state: "not_applicable",
        notApplicableReason: "not_sent_yet",
        mode: "dry_run",
      });
    });

    it("still reads mirroring off when the listing is off too", () => {
      expect(
        deriveZohoMirrorState("artwork", [WRITEBACK_OFF], {
          mode: "off",
          listingMode: "off",
          paid: null,
        }),
      ).toMatchObject({
        state: "not_applicable",
        notApplicableReason: "mirroring_off",
        mode: "off",
      });
    });
  });

  describe("an artwork reads its LAX listing's outcome too", () => {
    it("is failed when the listing dead-lettered after the Status was sent", () => {
      const dead = delivery("dead_lettered", { ...LISTING, lastError: "PRODUCT_NOT_FOUND" });
      expect(
        deriveZohoMirrorState("artwork", [
          delivery("succeeded", { ...STATUS, providerReference: "Products:1" }),
          dead,
        ]),
      ).toMatchObject({ state: "failed", error: "PRODUCT_NOT_FOUND" });
    });

    it("keeps a failed listing failed after a later Status write, until the listing is put right", () => {
      const later = [
        delivery("dead_lettered", LAX_ART_LISTING),
        delivery("succeeded", STATUS),
        delivery("succeeded", STOCK_CODE),
      ];
      expect(deriveZohoMirrorState("artwork", later).state).toBe("failed");
      expect(
        deriveZohoMirrorState("artwork", [
          ...later,
          skipped(ARTWORK_LISTING_SKIP.listingAlreadyInSync, LISTING),
        ]).state,
      ).toBe("mirrored");
    });

    it("keeps a failed Status failed after a later good listing write", () => {
      expect(
        deriveZohoMirrorState("artwork", [
          skipped(ARTWORK_WRITEBACK_SKIP.statusConflictRaised, STATUS),
          delivery("succeeded", LISTING),
        ]).state,
      ).toBe("failed");
    });

    it("is pending while the listing's newest delivery is still retrying", () => {
      const retrying = delivery("retryable", { ...LISTING, nextRetryAt: at(50) });
      expect(
        deriveZohoMirrorState("artwork", [delivery("succeeded", STATUS), retrying]),
      ).toMatchObject({ state: "pending", nextRetryAt: at(50).toISOString() });
    });

    it.each([ARTWORK_LISTING_SKIP.listingAlreadyInSync, ARTWORK_LISTING_SKIP.newerListingInZoho])(
      "is mirrored, in the listing's configured mode, when the listing skipped %s",
      (reason) => {
        expect(
          deriveZohoMirrorState("artwork", [skipped(reason, LISTING)], {
            mode: "off",
            listingMode: "live",
            paid: null,
          }),
        ).toMatchObject({ state: "mirrored", mode: "live" });
      },
    );

    it("never reads a listing skip as proof of live when the listing runs dry", () => {
      expect(
        deriveZohoMirrorState(
          "artwork",
          [skipped(ARTWORK_LISTING_SKIP.listingAlreadyInSync, LISTING)],
          { mode: "off", listingMode: "dry_run", paid: null },
        ),
      ).toMatchObject({ mode: "dry_run" });
    });

    it("reads a listing success as live whatever mode shop-api is told", () => {
      expect(
        deriveZohoMirrorState("artwork", [delivery("succeeded", LISTING)], {
          mode: "off",
          listingMode: "dry_run",
          paid: null,
        }),
      ).toMatchObject({ state: "mirrored", mode: "live" });
    });

    it("is a dry run when the listing's newest delivery was one", () => {
      expect(
        deriveZohoMirrorState("artwork", [
          delivery("succeeded", STATUS),
          skipped(ARTWORK_LISTING_SKIP.dryRun, LISTING),
        ]),
      ).toMatchObject({ state: "dry_run", mode: "dry_run" });
    });

    describe("with the writeback off and the listing live, the listing's deliveries report the listing's mode", () => {
      const writebackOffListingLive = { mode: "off", listingMode: "live", paid: null } as const;

      it("reports a dead-lettered listing as failed in live, not off", () => {
        expect(
          deriveZohoMirrorState(
            "artwork",
            [delivery("dead_lettered", { ...LISTING, lastError: "PRODUCT_NOT_FOUND" })],
            writebackOffListingLive,
          ),
        ).toMatchObject({ state: "failed", mode: "live", error: "PRODUCT_NOT_FOUND" });
      });

      it("reports an unfinished listing as pending in live, not mirroring off", () => {
        const retrying = delivery("retryable", { ...LAX_ART_LISTING, nextRetryAt: at(50) });
        expect(deriveZohoMirrorState("artwork", [retrying], writebackOffListingLive)).toMatchObject(
          {
            state: "pending",
            notApplicableReason: null,
            mode: "live",
            nextRetryAt: at(50).toISOString(),
          },
        );
      });

      it("still reads a Status writeback delivery against the writeback's mode", () => {
        // A write-back delivery waiting while the write-back is off never reads "mirroring off"
        // while the listing is on: it is passed over, and nothing else was sent.
        expect(
          deriveZohoMirrorState(
            "artwork",
            [delivery("pending", { ...STATUS, consumer: "zoho_artwork_writeback" })],
            writebackOffListingLive,
          ),
        ).toMatchObject({
          state: "not_applicable",
          notApplicableReason: "not_sent_yet",
          mode: "live",
        });
        expect(
          deriveZohoMirrorState(
            "artwork",
            [skipped(ARTWORK_WRITEBACK_SKIP.statusConflictRaised, STATUS)],
            writebackOffListingLive,
          ),
        ).toMatchObject({ state: "failed", mode: "off" });
      });

      it("leaves the listing's mode unknown when shop-api is not told it", () => {
        expect(
          deriveZohoMirrorState("artwork", [delivery("dead_lettered", LISTING)], {
            mode: "off",
            paid: null,
          }),
        ).toMatchObject({ state: "failed", mode: null });
      });
    });

    it("keeps the Status writeback's Zoho reference, not the listing's count of Products", () => {
      expect(
        deriveZohoMirrorState("artwork", [
          delivery("succeeded", {
            ...STATUS,
            consumer: "zoho_artwork_writeback",
            providerReference: "6400000000123",
          }),
          delivery("succeeded", { ...LISTING, providerReference: "Products:1" }),
        ]),
      ).toMatchObject({ state: "mirrored", providerReference: "6400000000123" });
    });
  });

  it("counts an artwork whose Zoho Status conflicts with LAX as failed", () => {
    expect(
      deriveZohoMirrorState("artwork", [
        skipped(ARTWORK_WRITEBACK_SKIP.statusConflictRaised, STATUS),
      ]),
    ).toMatchObject({ state: "failed", notApplicableReason: null, error: null });
  });

  it("is not applicable, not in the register, when the register entry is gone", () => {
    expect(
      deriveZohoMirrorState("artwork", [
        skipped(ARTWORK_WRITEBACK_SKIP.registerEntryMissing, STATUS),
      ]),
    ).toMatchObject({ state: "not_applicable", notApplicableReason: "not_in_register" });
  });

  describe("the configured mode and the order's payment", () => {
    const off = { mode: "off", paid: true } as const;

    it("says mirroring is off for an order with nothing sent while the fulfilment mirror is off", () => {
      expect(deriveZohoMirrorState("order", [], off)).toMatchObject({
        state: "not_applicable",
        notApplicableReason: "mirroring_off",
        mode: "off",
      });
    });

    it("says mirroring is off rather than sending while a delivery waits on a mirror that is off", () => {
      expect(deriveZohoMirrorState("order", [delivery("pending")], off)).toMatchObject({
        state: "not_applicable",
        notApplicableReason: "mirroring_off",
      });
    });

    it("still shows a failure, and a record already in Zoho, when the mirror is off", () => {
      expect(deriveZohoMirrorState("order", [delivery("dead_lettered")], off).state).toBe("failed");
      expect(deriveZohoMirrorState("order", [delivery("succeeded")], off).state).toBe("mirrored");
    });

    it("says an artwork with nothing sent is off only when its writeback and listing both are", () => {
      expect(
        deriveZohoMirrorState("artwork", [], { mode: "off", listingMode: "off", paid: null }),
      ).toMatchObject({ notApplicableReason: "mirroring_off", mode: "off" });
      expect(
        deriveZohoMirrorState("artwork", [], { mode: "off", listingMode: "dry_run", paid: null }),
      ).toMatchObject({ notApplicableReason: "not_sent_yet", mode: "dry_run" });
      expect(
        deriveZohoMirrorState("artwork", [], { mode: "live", listingMode: "off", paid: null }),
      ).toMatchObject({ notApplicableReason: "not_sent_yet", mode: "live" });
    });

    it("says only paid orders are sent for an unpaid order with nothing sent", () => {
      expect(deriveZohoMirrorState("order", [], { mode: "live", paid: false })).toMatchObject({
        state: "not_applicable",
        notApplicableReason: "not_paid",
        mode: "live",
      });
      expect(deriveZohoMirrorState("order", [], { mode: null, paid: true })).toMatchObject({
        notApplicableReason: "not_sent_yet",
      });
    });
  });

  describe("mode", () => {
    it("is unknown for a failure when shop-api is not told the mode, never assumed live", () => {
      expect(deriveZohoMirrorState("order", [delivery("dead_lettered")]).mode).toBeNull();
    });

    it("is the configured mode for a failure, so a dead letter in a dry run says dry run", () => {
      expect(
        deriveZohoMirrorState("order", [delivery("dead_lettered")], { mode: "dry_run", paid: true })
          .mode,
      ).toBe("dry_run");
    });

    it("is live for a mirrored record, which only a live run writes, whatever is configured now", () => {
      expect(
        deriveZohoMirrorState("order", [delivery("succeeded")], { mode: "dry_run", paid: true })
          .mode,
      ).toBe("live");
    });

    it("is the configured mode while a delivery is pending", () => {
      expect(
        deriveZohoMirrorState("order", [delivery("pending")], { mode: "live", paid: true }).mode,
      ).toBe("live");
      expect(deriveZohoMirrorState("order", [delivery("pending")]).mode).toBeNull();
    });
  });

  it("gives a meaning only to skip reasons the worker emits, from the shared constants", () => {
    const emitted = {
      // The same consumer carries the print group events and their skip reasons.
      order: [...Object.values(ORDER_MIRROR_SKIP), ...Object.values(GROUP_MIRROR_SKIP)] as string[],
      artwork: [
        ...Object.values(ARTWORK_WRITEBACK_SKIP),
        ...Object.values(ARTWORK_LISTING_SKIP),
      ] as string[],
    };
    for (const entity of ["order", "artwork"] as const) {
      const named = namedSkipReasons(entity);
      expect(named.length).toBeGreaterThan(0);
      for (const reason of named) expect(emitted[entity]).toContain(reason);
    }
  });
});
