import { describe, expect, it } from "vitest";
import {
  type GallerySaleFormValues,
  checkGalleryPaymentFields,
  checkGallerySale,
  galleryPaymentSummary,
  galleryPriceDescription,
  galleryReferenceLabel,
  galleryReservedFor,
  gallerySaleOutcome,
  gallerySaleStanding,
  gallerySoldInDetail,
} from "./gallery-sale.vm";

const PRINT = { id: "22222222-2222-4222-8222-222222222222", label: "Harbour at dusk" };
const CLIENT = { id: "33333333-3333-4333-8333-333333333333", label: "Test Client" };

const filled = (over: Partial<GallerySaleFormValues & { priceTyped: boolean }> = {}) => ({
  print: PRINT,
  pricePence: 45_000,
  client: null,
  fulfilment: "collect_new_cavendish" as const,
  paidInFull: "yes" as const,
  paymentMethod: "card_terminal" as const,
  paymentReference: " T-0042 ",
  priceTyped: true,
  ...over,
});

describe("checkGallerySale", () => {
  it("builds the request for a walk-in paid in full on the card terminal", () => {
    expect(checkGallerySale(filled())).toEqual({
      ok: true,
      body: {
        artworkId: PRINT.id,
        unitPricePence: 45_000,
        clientPartyId: null,
        paidInFull: true,
        paymentMethod: "card_terminal",
        paymentReference: "T-0042",
        fulfilment: "collect_new_cavendish",
      },
    });
  });

  it("names the client when there is one, and asks no payment while the print is reserved", () => {
    const checked = checkGallerySale(
      filled({ client: CLIENT, paidInFull: "no", paymentMethod: null, paymentReference: "" }),
    );
    expect(checked).toEqual({
      ok: true,
      body: expect.objectContaining({
        clientPartyId: CLIENT.id,
        paidInFull: false,
        paymentMethod: null,
        paymentReference: null,
      }),
    });
  });

  it("tells every missing answer at once, in staff's words", () => {
    const checked = checkGallerySale({
      print: null,
      pricePence: null,
      client: null,
      fulfilment: null,
      paidInFull: null,
      paymentMethod: null,
      paymentReference: "",
      priceTyped: false,
    });
    expect(checked).toEqual({
      ok: false,
      errors: {
        print: "Choose the print that was sold.",
        price: "Enter the amount the buyer pays in pounds.",
        fulfilment: "Choose the gallery the print is collected from.",
        paidInFull: "Say whether the buyer has paid in full.",
      },
    });
  });

  it("asks how a buyer paid in full paid, and the reference the statement shows", () => {
    expect(checkGallerySale(filled({ paymentMethod: null }))).toEqual({
      ok: false,
      errors: { paymentMethod: "Choose how the buyer paid." },
    });
    expect(checkGallerySale(filled({ paymentReference: "  " }))).toEqual({
      ok: false,
      errors: {
        paymentReference: "Enter the terminal receipt number, so finance can match the payment.",
      },
    });
    expect(
      checkGallerySale(
        filled({ paymentMethod: "bank_transfer", paymentReference: "x".repeat(121) }),
      ),
    ).toEqual({
      ok: false,
      errors: { paymentReference: "Enter the transfer reference in 120 characters or fewer." },
    });
  });

  it("takes cash with no reference", () => {
    const checked = checkGallerySale(filled({ paymentMethod: "cash", paymentReference: "" }));
    expect(checked.ok && checked.body.paymentReference).toBeNull();
  });

  it("refuses an amount that is not money", () => {
    expect(checkGallerySale(filled({ pricePence: null, priceTyped: true }))).toEqual({
      ok: false,
      errors: { price: "Enter an amount in pounds, like 1200 or 1200.50." },
    });
  });
});

describe("gallery payment words", () => {
  it("names the reference per method, none for cash", () => {
    expect(galleryReferenceLabel("card_terminal")).toBe("Terminal receipt number");
    expect(galleryReferenceLabel("bank_transfer")).toBe("Transfer reference");
    expect(galleryReferenceLabel("cash")).toBeNull();
    expect(galleryReferenceLabel(null)).toBeNull();
  });

  it("summarises a payment for the orders list", () => {
    expect(galleryPaymentSummary({ paymentMethod: "card_terminal", paymentReference: "T-1" })).toBe(
      "Card terminal · T-1",
    );
    expect(galleryPaymentSummary({ paymentMethod: "cash", paymentReference: null })).toBe("Cash");
    expect(galleryPaymentSummary({ paymentMethod: null, paymentReference: null })).toBeNull();
  });

  it("checks the full payment of a reserved sale with the same rules", () => {
    expect(checkGalleryPaymentFields({ paymentMethod: "cash", paymentReference: "x" })).toEqual({
      ok: true,
      paymentMethod: "cash",
      paymentReference: null,
    });
  });

  it("says what happened to the print", () => {
    const base = { orderReference: "LAX-S-10041", printLabel: null, editionNumber: 7 };
    expect(gallerySaleOutcome({ ...base, status: "sold", printLabel: "7/24" })).toBe(
      "Gallery sale LAX-S-10041 recorded: print 7/24 sold",
    );
    expect(gallerySaleOutcome({ ...base, status: "reserved" })).toBe(
      "Gallery sale LAX-S-10041 recorded: print number 7 reserved until paid in full",
    );
    expect(gallerySaleOutcome({ ...base, status: "cancelled", editionNumber: null })).toBe(
      "Gallery sale LAX-S-10041 cancelled: the print is back on sale",
    );
  });
});

describe("a Reserved gallery sale (review finding 7)", () => {
  it("needs a client: a walk-in buyer pays in full there and then", () => {
    expect(
      checkGallerySale(
        filled({ client: null, paidInFull: "no", paymentMethod: null, paymentReference: "" }),
      ),
    ).toEqual({
      ok: false,
      errors: {
        client:
          "Choose the client the print is reserved for. A walk-in buyer pays in full there and then.",
      },
    });
    expect(checkGallerySale(filled({ client: null, paidInFull: "yes" })).ok).toBe(true);
  });
});

describe("galleryPriceDescription (review finding 8)", () => {
  it("names the listing price, and warns when the amount typed differs from it", () => {
    expect(galleryPriceDescription(undefined, null)).toBe(
      "In pounds, VAT included, as on LAX Shop.",
    );
    expect(galleryPriceDescription(45_000, 45_000)).toBe(
      "In pounds, VAT included, as on LAX Shop. Listing price £450.00.",
    );
    expect(galleryPriceDescription(45_000, 4_500)).toBe(
      "Differs from the listing price of £450.00. Check it: the invoice and VAT follow this amount.",
    );
  });
});

describe("checkGalleryPaymentFields uses shop-domain's rule (review finding 11)", () => {
  it("words each of the domain's problems for the method chosen", () => {
    expect(checkGalleryPaymentFields({ paymentMethod: null, paymentReference: "" })).toEqual({
      ok: false,
      errors: { paymentMethod: "Choose how the buyer paid." },
    });
    expect(
      checkGalleryPaymentFields({ paymentMethod: "bank_transfer", paymentReference: " " }),
    ).toEqual({
      ok: false,
      errors: {
        paymentReference: "Enter the transfer reference, so finance can match the payment.",
      },
    });
    expect(
      checkGalleryPaymentFields({
        paymentMethod: "card_terminal",
        paymentReference: "x".repeat(121),
      }),
    ).toEqual({
      ok: false,
      errors: {
        paymentReference: "Enter the terminal receipt number in 120 characters or fewer.",
      },
    });
    expect(
      checkGalleryPaymentFields({ paymentMethod: "cash", paymentReference: "ignored" }),
    ).toEqual({ ok: true, paymentMethod: "cash", paymentReference: null });
  });
});

describe("the Orders list's Sold in detail (findings 5 and 7)", () => {
  const NOW = new Date("2026-11-24T10:00:00.000Z");
  const sold = {
    status: "sold" as const,
    paymentMethod: "card_terminal" as const,
    paymentReference: "T-0042",
  };

  it("says how long a Reserved sale has held its print, in London days", () => {
    expect(galleryReservedFor("2026-11-24T08:00:00.000Z", NOW)).toBe("Reserved today");
    expect(galleryReservedFor("2026-11-23T23:30:00.000Z", NOW)).toBe("Reserved 1 day");
    expect(galleryReservedFor("2026-11-12T09:00:00.000Z", NOW)).toBe("Reserved 12 days");
    expect(
      gallerySoldInDetail(
        {
          status: "pending_payment",
          createdAt: "2026-11-12T09:00:00.000Z",
          gallerySale: { status: "reserved", paymentMethod: null, paymentReference: null },
        },
        NOW,
      ),
    ).toBe("Reserved 12 days");
  });

  it("names a refund before the payment of a Sold sale, and in the CSV standing", () => {
    const at = "2026-11-20T09:00:00.000Z";
    expect(gallerySoldInDetail({ status: "paid", createdAt: at, gallerySale: sold }, NOW)).toBe(
      "Card terminal · T-0042",
    );
    expect(gallerySoldInDetail({ status: "refunded", createdAt: at, gallerySale: sold }, NOW)).toBe(
      "Refunded · Card terminal · T-0042",
    );
    expect(
      gallerySoldInDetail({ status: "partially_refunded", createdAt: at, gallerySale: sold }, NOW),
    ).toBe("Partly refunded · Card terminal · T-0042");
    expect(gallerySaleStanding({ status: "refunded", gallerySale: sold })).toBe("Refunded");
    expect(gallerySaleStanding({ status: "paid", gallerySale: sold })).toBe("Sold");
    expect(gallerySaleStanding({ status: "paid", gallerySale: null })).toBeNull();
  });
});
