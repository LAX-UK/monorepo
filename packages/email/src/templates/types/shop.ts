import type { StoredEmailAttachment, TemplateDomainSlice } from "./shared.js";

const names = [
  "shop-order-receipt",
  "shop-invoice-issued",
  "shop-guest-order-link",
  "shop-artwork-enquiry-alert",
  "shop-edition-available-notify",
  "shop-release-alert-confirm",
  "shop-release-alert",
  "shop-zoho-dead-letter-notice",
  "shop-production-started",
  "shop-delivery-quote-requested",
  "shop-delivery-quote-ready",
  "shop-delivery-quote-declined",
  "shop-print-swapped",
  "shop-dispatch-notice",
  "shop-checkout-ops-alert",
  "shop-refund-issued",
  "shop-cancellation-confirmed",
  "shop-return-closed-seller",
  "shop-payout-reduced-seller",
  "art-general-enquiry-alert",
  "art-enquiry-received",
  "art-artist-application-received",
  "art-artist-application-more-info",
  "art-artist-application-declined",
  "art-artist-application-welcome",
] as const;

type ShopTemplateName = (typeof names)[number];

type ShopTemplateVars = {
  /**
   * "Your invoice": the invoice Books issued for a paid Shop order, with LAX's stored copy of its
   * PDF attached. Sent once per issued invoice, only when Books issued it live; never for a
   * rehearsal or the test organisation. Every figure is the order's own, formatted by the sender.
   */
  "shop-invoice-issued": {
    userName?: string | null;
    /** "LAX-INV-000124": the Shop's own number, which Books keeps. */
    invoiceNumber: string;
    /** "LAX-S-10482". */
    orderReference: string;
    /** "£595.00". */
    total: string;
    /** "Thu 12 Nov, 14:05 GMT". */
    paidOn: string;
    /** LAX's stored copy, read from document storage at send time; nothing is stored twice. */
    storedAttachment: StoredEmailAttachment;
    orderUrl: string;
    /**
     * An original sold directly in the Shop: the work's title. It has no order of its own, so the
     * email names the original and links to the buyer's account.
     */
    originalTitle?: string;
  };
  "shop-order-receipt": {
    orderId: string;
    /** "LAX-S-10482"; absent on receipts queued before orders had references. */
    orderReference?: string;
    totalAmount: string;
    /** Absent when the order recorded no VAT rate. */
    vatAmount?: string;
    orderUrl: string;
    lineSummary: string;
    /** True for a guest order: the link opens it without an account. */
    guest?: boolean;
  };
  "shop-guest-order-link": {
    orderReference: string;
    orderUrl: string;
    /** "29 November 2026": when the link stops opening the order. */
    expiresOn: string;
  };
  "shop-artwork-enquiry-alert": {
    artworkTitle: string;
    artworkSlug: string;
    artworkUrl: string;
    buyerEmail: string;
    /** Name typed in the enquiry form. */
    buyerName?: string;
    /** True when the enquiry was sent without a LAX account. */
    guest?: boolean;
    message?: string;
    contactPhone?: string;
    /** Storefront the enquiry came from; absent on alerts queued before lax art branding. */
    storefront?: "shop" | "art";
  };
  "shop-edition-available-notify": {
    artworkTitle: string;
    artworkUrl: string;
    /** Absent on alerts queued before the artist was named in the email. */
    artistName?: string;
    /**
     * Stops every waiting alert for the address without signing in. Absent on alerts queued
     * before guest alerts existed. Now the shared alert engine's stop link; emails queued before
     * that carry the edition alert's own link, which still works.
     */
    unsubscribeUrl?: string;
    /** Where an account holder manages their alerts; absent for a guest. */
    manageUrl?: string;
  };
  /** Double opt-in: the link that turns a release alert request into a subscription. */
  "shop-release-alert-confirm": {
    confirmUrl: string;
    expirationHours: number;
    /** Stops alerts for the address; also sent as the mail app's one-click List-Unsubscribe. */
    unsubscribeUrl: string;
  };
  /** A new edition has been published. */
  "shop-release-alert": {
    artworkTitle: string;
    artistName?: string;
    artworkUrl: string;
    /** Stops alerts for the address; also sent as the mail app's one-click List-Unsubscribe. */
    unsubscribeUrl: string;
  };
  "shop-zoho-dead-letter-notice": {
    eventId: string;
    deliveryId: string;
    eventType: string;
    lastError: string;
  };
  "shop-production-started": {
    /** "LAX-S-10482"; absent on emails queued before orders had references. */
    orderReference?: string;
    artworkTitle: string;
    /** "Edition 3", "Proof 1" or "Open edition". */
    editionLabel: string;
  };
  "shop-delivery-quote-requested": {
    orderReference: string;
    /** "Germany": the country as the buyer reads it, never the code. */
    countryName: string;
    /** When the held print is released if the quote is not paid: "12 November 2026". */
    holdUntilOn: string;
    /** One line per print, as the receipt words them. */
    itemsSummary: string;
  };
  "shop-delivery-quote-ready": {
    orderReference: string;
    countryName: string;
    carrier: string;
    service?: string;
    leadTimeNote?: string;
    /** "£85.00": delivery, with insurance included. */
    deliveryPrice: string;
    /** "£505.00": the prints and the delivery together. */
    totalPrice: string;
    /** When the held print is released if the quote is not paid: "12 November 2026". */
    validUntilOn: string;
    /** Opens the order, where the buyer accepts the quote and pays. */
    orderUrl: string;
  };
  "shop-delivery-quote-declined": {
    orderReference: string;
    countryName: string;
    /** Why, in the gallery's words. */
    note: string;
    collectionUrl: string;
  };
  "shop-print-swapped": {
    /** "LAX-S-10482". */
    orderReference: string;
    artworkTitle: string;
    /** The print the buyer was first told about: "7/24". */
    previousLabel: string;
    /** The print being sent instead: "9/24". */
    newLabel: string;
  };
  "shop-dispatch-notice": {
    /** "LAX-S-10482"; absent on notices queued before orders had references. */
    orderReference?: string;
    artworkTitle: string;
    trackingUrl: string | null;
    fulfilmentSummary: string;
  };
  "shop-checkout-ops-alert": {
    alertKind: string;
    orderId: string;
    detail: string;
  };
  "shop-refund-issued": {
    orderId: string;
    /** "LAX-S-10482"; absent on emails queued before orders had references. */
    orderReference?: string;
    amountPence: number;
    buyerEmail: string;
  };
  "shop-cancellation-confirmed": {
    orderId: string;
    /** "LAX-S-10482"; absent on emails queued before orders had references. */
    orderReference?: string;
    artworkTitle: string;
    /** What goes back to the card: the item's price less anything already refunded. */
    amountPence: number;
  };
  /** To the seller of a returned print; never carries anything about the buyer. */
  "shop-return-closed-seller": {
    artworkTitle: string;
    /** "Edition 3", "Proof 1" or "Open edition". */
    editionLabel: string;
    stockOutcome: "back_on_sale" | "in_stock_not_on_sale" | "written_off";
    payout: "none" | "withheld" | "recovered";
  };
  /**
   * To the seller when a refund review lowers their payout (including to nothing). Carries
   * nothing about the buyer or the reason for the refund.
   */
  "shop-payout-reduced-seller": {
    artworkTitle: string;
    /** "Edition 3", "Proof 1" or "Open edition". */
    editionLabel: string;
    /** What the buyer was refunded for this print, the part that came off the payout. */
    refundedPence: number;
    /** The payout after the review; 0 when nothing will be paid. */
    payoutNowPence: number;
    /** "Fri 18 Dec", the day it can be paid; null while that is not known. */
    payableOn: string | null;
    /** The payout in lax account. */
    payoutUrl: string;
  };
  "art-general-enquiry-alert": {
    topicLabel: string;
    buyerEmail: string;
    /** Name typed in the enquiry form. */
    buyerName?: string;
    /** True when the enquiry was sent without a LAX account. */
    guest?: boolean;
    message: string;
    contextSlug?: string;
    contactPhone?: string;
  };
  /** The sender's copy of an enquiry: its reference, what happens next, the gallery's lines. */
  "art-enquiry-received": {
    /** "E-2041". */
    reference: string;
    /** The name typed in the form, if any. */
    recipientName?: string;
    /** A work on its page, or the topic of a general enquiry. */
    topic: "artwork" | "general" | "private_viewing" | "art_advisory" | "selling" | "exhibition";
    artworkTitle?: string;
    artworkUrl?: string;
    /** Where it was sent; decides which storefront's footer the email carries. */
    storefront: "shop" | "art";
  };
  /** The applicant's copy of an artist application they sent. */
  "art-artist-application-received": {
    artistName: string;
    reference: string;
    /** How long the gallery takes to reply, in weeks. */
    replyWeeks: number;
    applicationUrl: string;
  };
  /** The gallery asks the applicant something before deciding. */
  "art-artist-application-more-info": {
    artistName: string;
    reference: string;
    message: string;
    applicationUrl: string;
  };
  "art-artist-application-declined": {
    artistName: string;
    reference: string;
    reason: string;
    /** The date a new application may be sent, written out ("28 April 2027"). */
    reapplyFrom: string;
    applicationUrl: string;
  };
  /** Acceptance: the artist portal is open to the applicant's account. */
  "art-artist-application-welcome": {
    artistName: string;
    reference: string;
    portalUrl: string;
  };
};

export const shopTemplates = {
  names,
  vars: {} as ShopTemplateVars,
  recipientResolution: {
    "shop-order-receipt": "snapshot",
    "shop-guest-order-link": "snapshot",
    "shop-artwork-enquiry-alert": "snapshot",
    "shop-invoice-issued": "snapshot",
    "shop-edition-available-notify": "snapshot",
    "shop-release-alert-confirm": "snapshot",
    "shop-release-alert": "snapshot",
    "shop-zoho-dead-letter-notice": "snapshot",
    "shop-production-started": "snapshot",
    "shop-delivery-quote-requested": "snapshot",
    "shop-delivery-quote-ready": "snapshot",
    "shop-delivery-quote-declined": "snapshot",
    "shop-print-swapped": "snapshot",
    "shop-dispatch-notice": "snapshot",
    "shop-checkout-ops-alert": "snapshot",
    "shop-refund-issued": "snapshot",
    "shop-cancellation-confirmed": "snapshot",
    "shop-return-closed-seller": "snapshot",
    "shop-payout-reduced-seller": "snapshot",
    "art-general-enquiry-alert": "snapshot",
    "art-enquiry-received": "snapshot",
    "art-artist-application-received": "snapshot",
    "art-artist-application-more-info": "snapshot",
    "art-artist-application-declined": "snapshot",
    "art-artist-application-welcome": "snapshot",
  },
} satisfies TemplateDomainSlice<ShopTemplateName, ShopTemplateVars>;

export type { ShopTemplateName, ShopTemplateVars };
