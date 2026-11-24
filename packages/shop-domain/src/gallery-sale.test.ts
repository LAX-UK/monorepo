import { describe, expect, it } from "vitest";
import {
  GALLERY_PAYMENT_REFERENCE_MAX_LENGTH,
  checkGalleryPayment,
  galleryOrderSubject,
  galleryPaymentNeedsReference,
  galleryReservationNeedsClient,
  gallerySaleStatus,
  isGalleryOrderSubject,
} from "./gallery-sale.js";

describe("checkGalleryPayment", () => {
  it("needs a method", () => {
    expect(checkGalleryPayment({ paymentMethod: null, paymentReference: "T-1" })).toEqual({
      ok: false,
      problems: [{ field: "paymentMethod", code: "missing" }],
    });
    expect(checkGalleryPayment({ paymentMethod: "cheque", paymentReference: "1" }).ok).toBe(false);
  });

  it("needs a trimmed reference for the card terminal and bank transfers", () => {
    for (const method of ["card_terminal", "bank_transfer"] as const) {
      expect(galleryPaymentNeedsReference(method)).toBe(true);
      expect(checkGalleryPayment({ paymentMethod: method, paymentReference: "   " })).toEqual({
        ok: false,
        problems: [{ field: "paymentReference", code: "missing" }],
      });
      expect(checkGalleryPayment({ paymentMethod: method, paymentReference: " T-0042 " })).toEqual({
        ok: true,
        paymentMethod: method,
        paymentReference: "T-0042",
      });
    }
  });

  it("refuses a reference longer than the column holds", () => {
    const long = "x".repeat(GALLERY_PAYMENT_REFERENCE_MAX_LENGTH + 1);
    expect(checkGalleryPayment({ paymentMethod: "card_terminal", paymentReference: long })).toEqual(
      { ok: false, problems: [{ field: "paymentReference", code: "too_long" }] },
    );
    const exact = "x".repeat(GALLERY_PAYMENT_REFERENCE_MAX_LENGTH);
    expect(
      checkGalleryPayment({ paymentMethod: "card_terminal", paymentReference: exact }).ok,
    ).toBe(true);
  });

  it("never stores a reference for cash", () => {
    expect(galleryPaymentNeedsReference("cash")).toBe(false);
    expect(checkGalleryPayment({ paymentMethod: "cash", paymentReference: "ignored" })).toEqual({
      ok: true,
      paymentMethod: "cash",
      paymentReference: null,
    });
  });
});

describe("gallerySaleStatus", () => {
  it("is Sold only once paid in full, Reserved before, Cancelled if staff cancelled it", () => {
    expect(gallerySaleStatus({ paidInFullAt: null, cancelledAt: null })).toBe("reserved");
    expect(gallerySaleStatus({ paidInFullAt: new Date(), cancelledAt: null })).toBe("sold");
    expect(gallerySaleStatus({ paidInFullAt: null, cancelledAt: "2026-11-24T10:00:00Z" })).toBe(
      "cancelled",
    );
  });
});

describe("gallery order subject", () => {
  it("is recognised by its prefix and never empty", () => {
    expect(galleryOrderSubject("abc")).toBe("gallery:abc");
    expect(isGalleryOrderSubject("gallery:abc")).toBe(true);
    expect(isGalleryOrderSubject("gallery:")).toBe(false);
    expect(isGalleryOrderSubject("guest:abc")).toBe(false);
    expect(isGalleryOrderSubject("user_123")).toBe(false);
  });
});

describe("galleryReservationNeedsClient", () => {
  it("lets a walk-in buyer pay in full, but reserves a print only for a client", () => {
    expect(galleryReservationNeedsClient({ paidInFull: true, clientPartyId: null })).toBe(false);
    expect(galleryReservationNeedsClient({ paidInFull: false, clientPartyId: null })).toBe(true);
    expect(galleryReservationNeedsClient({ paidInFull: false, clientPartyId: "p-1" })).toBe(false);
  });
});
