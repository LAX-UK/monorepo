import type { EnquirySender } from "../enquiry-sender.js";
import type { GeneralEnquiryTopic } from "./editorial.repository.js";

/** Opaque transaction handle passed from infrastructure (same DB tx as the business write). */
export type ShopNotificationTx = unknown;

export type ShopNotificationPublisher = {
  queueOrderReceipt(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderId: string;
      /** "LAX-S-10482", what the shopper quotes. */
      orderReference: string;
      totalPence: number;
      /** VAT included in the total; null when the order recorded no VAT rate. */
      vatAmountPence: number | null;
      storefrontUrl: string;
      /** A guest order's emailed link, which opens the order without an account. */
      guestOrderUrl?: string;
      lines: Array<{
        artworkTitle: string;
        artworkSlug: string;
        /** What the buyer was told about the print, worded by the edition contract; null when nothing is recorded. */
        editionDetail: string | null;
        unitPricePence: number;
      }>;
    },
  ): Promise<void>;

  /** A fresh link to a guest order, sent when the guest asks for one. */
  queueGuestOrderLink(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      to: string;
      orderReference: string;
      orderUrl: string;
      /** "29 November 2026". */
      expiresOn: string;
    },
  ): Promise<void>;

  queueEnquiryAlert(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      artworkSlug: string;
      artworkTitle: string;
      artworkUrl: string;
      sender: EnquirySender;
      opsEmail: string;
      salesChannel: "shop" | "art";
      message?: string | undefined;
      contactPhone?: string | undefined;
    },
  ): Promise<void>;

  /**
   * The sender's copy of an enquiry, with its reference. Goes to the address typed in the form,
   * else the account's.
   */
  queueEnquiryAcknowledgement(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      sender: EnquirySender;
      reference: string;
      storefront: "shop" | "art";
      topic: "artwork" | Exclude<GeneralEnquiryTopic, "order_problem">;
      artworkTitle?: string;
      artworkUrl?: string;
    },
  ): Promise<void>;

  /** Staff alert for a lax art general enquiry (contact, viewing, advisory, selling). */
  queueGeneralEnquiryAlert(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      sender: EnquirySender;
      opsEmail: string;
      topic: GeneralEnquiryTopic;
      contextSlug: string | null;
      message: string;
      phone: string | null;
    },
  ): Promise<void>;

  /** Edition alert: the edition someone asked about can be bought again. */
  queueEditionAvailable(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      /** Resolved by the caller: the account's address, else the one the guest gave. */
      to: string;
      artworkSlug: string;
      artworkTitle: string;
      artistName: string;
      artworkUrl: string;
      /** The alert engine's stop link for this address; also sent as List-Unsubscribe. */
      unsubscribeUrl: string;
      /** Where an account holder manages their alerts; absent for a guest. */
      manageUrl?: string;
    },
  ): Promise<void>;

  /** Release alert double opt-in: the link that confirms an address. */
  queueReleaseAlertConfirmation(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      to: string;
      confirmUrl: string;
      expirationHours: number;
      /** Stops alerts for the address; also sent as List-Unsubscribe. */
      unsubscribeUrl: string;
    },
  ): Promise<void>;

  /** Release alert: a new edition has been published. */
  queueReleaseAlert(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      to: string;
      artworkTitle: string;
      artistName: string;
      artworkUrl: string;
      /** Stops alerts for the address; also sent as List-Unsubscribe. */
      unsubscribeUrl: string;
    },
  ): Promise<void>;

  queueCheckoutOpsAlert(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      opsEmail: string;
      alertKind: string;
      orderId: string;
      detail: string;
    },
  ): Promise<void>;

  queueDispatchNotice(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderReference: string;
      artworkTitle: string;
      trackingUrl: string | null;
      fulfilmentSummary: string;
    },
  ): Promise<void>;

  queueRefundIssued(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderId: string;
      orderReference: string;
      amountPence: number;
    },
  ): Promise<void>;

  /** The buyer's confirmation that an item was cancelled after possession and is being refunded. */
  queueCancellationConfirmed(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderId: string;
      orderReference: string;
      artworkTitle: string;
      /** The refund the cancellation makes. */
      amountPence: number;
    },
  ): Promise<void>;

  /** The buyer's notice that their print has gone into production. */
  queueProductionStarted(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderReference: string;
      artworkTitle: string;
      /** "Edition 3", "Proof 1" or "Open edition". */
      editionLabel: string;
    },
  ): Promise<void>;

  /** The buyer's confirmation that their delivery quote request is in and the print is held. */
  queueDeliveryQuoteRequested(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderReference: string;
      /** "Germany", as the buyer reads it. */
      countryName: string;
      /** When the held print is released if the quote is not paid: "12 November 2026". */
      holdUntilOn: string;
      /** One line per print, worded as the receipt words them. */
      itemsSummary: string;
    },
  ): Promise<void>;

  /** The buyer's delivery quote: the price, the carrier, and the link to accept it and pay. */
  queueDeliveryQuoteReady(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderReference: string;
      countryName: string;
      carrier: string;
      service: string | null;
      leadTimeNote: string | null;
      /** "£85.00": delivery, with insurance included. */
      deliveryPrice: string;
      /** "£505.00": the prints and the delivery together. */
      totalPrice: string;
      /** When the held print is released if the quote is not paid: "12 November 2026". */
      validUntilOn: string;
      /** Where the buyer opens the order to accept the quote and pay. */
      orderUrl: string;
    },
  ): Promise<void>;

  /** The buyer's notice that the gallery cannot deliver there, and the print is released. */
  queueDeliveryQuoteDeclined(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      fallbackEmail: string | null;
      orderReference: string;
      countryName: string;
      note: string;
      /** Where collection is explained. */
      collectionUrl: string;
    },
  ): Promise<void>;

  /** The buyer's notice that the numbered print they were told about has been replaced. */
  queuePrintSwapped(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      identitySubjectId: string;
      /** A guest buyer's address, used when the identity has no account email. */
      fallbackEmail: string | null;
      orderReference: string;
      artworkTitle: string;
      previousLabel: string;
      newLabel: string;
    },
  ): Promise<void>;

  /**
   * Tells the seller of a returned print that staff have received it, what it means for their
   * stock and for their payout. Carries nothing about the buyer.
   */
  queueReturnClosedSeller(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      sellerIdentitySubjectId: string;
      artworkTitle: string;
      /** "Edition 3", "Proof 1" or "Open edition". */
      editionLabel: string;
      stockOutcome: "back_on_sale" | "in_stock_not_on_sale" | "written_off";
      payout: "none" | "withheld" | "recovered";
    },
  ): Promise<void>;

  /**
   * Tells a seller that a refund review lowered their payout: what the buyer was refunded for the
   * print and what the payout is now. Carries nothing about the buyer or the reason.
   */
  queuePayoutReducedSeller(
    tx: ShopNotificationTx,
    input: {
      idempotencyKey: string;
      sellerIdentitySubjectId: string;
      artworkTitle: string;
      /** "Edition 3", "Proof 1" or "Open edition". */
      editionLabel: string;
      /** The part of the refund that came off the payout. */
      refundedPence: number;
      /** The payout after the review; 0 when nothing will be paid. */
      payoutNowPence: number;
      /** "Fri 18 Dec", or null while the payout has no date. */
      payableOn: string | null;
      payoutUrl: string;
    },
  ): Promise<void>;
};
