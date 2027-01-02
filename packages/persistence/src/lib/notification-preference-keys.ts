import { PARTNER_CLOSING_TODAY_EMAIL_ON } from "@auction/domain";
import type { NotificationPreference } from "@auction/types";

const DEFAULTS: NotificationPreference = {
  userId: "",
  outbidInApp: true,
  wonInApp: true,
  lostInApp: true,
  endingSoonInApp: true,
  watchlistInApp: true,
  paymentInApp: true,
  newSalesInApp: true,
  artistAlertsInApp: true,
  searchAlertsInApp: true,
  identityInApp: true,
  registrationInApp: true,
  outbidPush: true,
  wonPush: true,
  endingSoonPush: false,
  outbidEmail: true,
  wonEmail: true,
  lostEmail: true,
  endingSoonEmail: true,
  watchlistEmail: false,
  paymentEmail: true,
  lotEndedSellerEmail: true,
  submissionUpdatesEmail: true,
  submissionUpdatesPush: true,
  outbidWhatsapp: false,
  wonWhatsapp: false,
  lostWhatsapp: false,
  endingSoonWhatsapp: false,
  watchlistWhatsapp: false,
  paymentWhatsapp: false,
  lotEndedSellerWhatsapp: false,
  quietStart: null,
  quietEnd: null,
  quietTimeZone: "Europe/London",
  updatedAt: new Date(),
};

export function defaultNotificationPreference(userId: string): NotificationPreference {
  return { ...DEFAULTS, userId, updatedAt: new Date() };
}

type NotificationTypeConfig = {
  inApp: keyof NotificationPreference | null;
  push: keyof NotificationPreference | null;
  email: keyof NotificationPreference | null;
  whatsapp: keyof NotificationPreference | null;
  template: string | null;
};

const NOTIFICATION_TYPE_CONFIG: Record<string, NotificationTypeConfig> = {
  outbid: {
    inApp: "outbidInApp",
    push: "outbidPush",
    email: "outbidEmail",
    whatsapp: "outbidWhatsapp",
    template: "bid-outbid",
  },
  lot_cancelled: {
    inApp: "outbidInApp",
    push: "outbidPush",
    email: "outbidEmail",
    whatsapp: "outbidWhatsapp",
    template: null,
  },
  lot_won: {
    inApp: "wonInApp",
    push: "wonPush",
    email: "wonEmail",
    whatsapp: "wonWhatsapp",
    template: "lot-won",
  },
  lot_lost: {
    inApp: "lostInApp",
    push: null,
    email: "lostEmail",
    whatsapp: "lostWhatsapp",
    template: null,
  },
  lot_ending_soon: {
    inApp: "endingSoonInApp",
    push: "endingSoonPush",
    email: "endingSoonEmail",
    whatsapp: "endingSoonWhatsapp",
    template: "lot-closing-soon",
  },
  watchlist_starting: {
    inApp: "watchlistInApp",
    push: null,
    email: "watchlistEmail",
    whatsapp: "watchlistWhatsapp",
    template: null,
  },
  /**
   * A reminder the person set on a watched lot: it follows their "Watching" switches, in
   * the app and by email.
   */
  watchlist_reminder: {
    inApp: "watchlistInApp",
    push: null,
    email: "watchlistEmail",
    whatsapp: null,
    template: "watched-lot-reminder",
  },
  /**
   * A new sale was announced. It follows the New sales app switch; the email goes through the
   * alert engine's own digest, not through this dispatcher.
   */
  sale_announced: {
    inApp: "newSalesInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /**
   * New lots by an artist the person follows. It follows the Artists you follow app switch; the
   * email goes through the alert engine's own digest, not through this dispatcher.
   */
  artist_lots_listed: {
    inApp: "artistAlertsInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /** New lots matching a saved search: the Saved searches app switch; the email is the digest. */
  search_lots_listed: {
    inApp: "searchAlertsInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /**
   * The result of an identity check. The email is transactional and always sent: a decline carries
   * the steps to try again and how to reach us. The app notice follows the Identity check switch.
   * Both are written with the decision, not through the dispatcher, so there is no template here.
   * A request to send the documents again is not here: it waits for the person to act, so it is
   * always delivered.
   */
  kyc_approved: {
    inApp: "identityInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  kyc_declined: {
    inApp: "identityInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /**
   * Staff decided a request to bid, or changed a limit. The email is always sent: it carries the
   * decision and the limit the person bids under. The app notice follows the Registrations and
   * limits switch.
   */
  sale_registration_decided: {
    inApp: "registrationInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  bidding_limit_changed: {
    inApp: "registrationInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  watchlist_ending_soon: {
    inApp: "endingSoonInApp",
    push: "endingSoonPush",
    email: "endingSoonEmail",
    whatsapp: "endingSoonWhatsapp",
    template: "lot-closing-soon",
  },
  payment_received: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "payment-receipt",
  },
  payment_due: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "payment-invoice",
  },
  /** Reminders and the notices after a buyer default are part of paying, so they follow the payment switches. */
  payment_reminder: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "payment-reminder",
  },
  buyer_default_notice: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "buyer-default-notice",
  },
  /** Order updates on a purchased lot share the payment switches: they are transactional. */
  lot_ready_for_collection: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "lot-fulfilment-update",
  },
  lot_shipped: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "lot-fulfilment-update",
  },
  /** A courier quote ready to accept is part of the purchase, so it follows the payment switches. */
  delivery_quote_ready: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: null,
    template: "lot-fulfilment-update",
  },
  /** The team cannot deliver: the buyer's answer to their request, so it follows the same switches. */
  delivery_quote_declined: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: null,
    template: "lot-fulfilment-update",
  },
  /** A payout that failed or was reversed: the seller's money, so it follows the payment switches. */
  payout_problem: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: null,
    template: null,
  },
  /** A maximum lowered to the bid ceiling: told in the product only, under the outbid switch. */
  bid_amount_capped: {
    inApp: "outbidInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /** A maximum bid that stopped at a bidding limit: told in the product only. */
  bid_refused_limit: {
    inApp: "outbidInApp",
    push: null,
    email: null,
    whatsapp: null,
    template: null,
  },
  /**
   * Access requests are always delivered, in the product and by email: they wait for, or carry,
   * a decision.
   */
  access_requested: {
    inApp: null,
    push: null,
    email: null,
    whatsapp: null,
    template: "access-requested-notice",
  },
  access_request_decided: {
    inApp: null,
    push: null,
    email: null,
    whatsapp: null,
    template: "access-request-decided-notice",
  },
  lot_delivered: {
    inApp: "paymentInApp",
    push: null,
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    template: "lot-fulfilment-update",
  },
  lot_ended_seller: {
    inApp: null,
    push: null,
    email: "lotEndedSellerEmail",
    whatsapp: "lotEndedSellerWhatsapp",
    template: "lot-ended-seller",
  },
  submission_approved: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "submission-approved",
  },
  submission_converted: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "submission-converted",
  },
  submission_rejected: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "submission-rejected",
  },
  submission_draft_reminder: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "submission-draft-reminder",
  },
  submission_changes_requested: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "submission-changes-requested",
  },
  consignment_agreement_reminder: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "consignment-agreement-reminder",
  },
  /**
   * The payout bank account changed: in-app and by email to every owner, admin and finance
   * member. No preference turns it off; it is a fraud signal.
   */
  payout_bank_changed: {
    inApp: null,
    push: null,
    email: null,
    whatsapp: null,
    template: "payout-bank-changed-notice",
  },
  /** After-sale and account changes on a consignment, each worded by the service that sends it. */
  consignment_update: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "consignment-update",
  },
  /** A message on a consignment's thread: to the account from a specialist, or to the specialist. */
  consignment_message: {
    inApp: null,
    push: "submissionUpdatesPush",
    email: "submissionUpdatesEmail",
    whatsapp: null,
    template: "consignment-update",
  },
};

export function emailPreferenceKey(type: string): keyof NotificationPreference | null {
  return NOTIFICATION_TYPE_CONFIG[type]?.email ?? null;
}

export function whatsappPreferenceKey(type: string): keyof NotificationPreference | null {
  return NOTIFICATION_TYPE_CONFIG[type]?.whatsapp ?? null;
}

/**
 * Templates that are built and mapped but not sent yet: the email channel skips them and their
 * switches still read as having no email behind them. Remove a template here when its sender ships.
 */
const TEMPLATES_NOT_SENT_YET: ReadonlySet<string> = new Set(
  PARTNER_CLOSING_TODAY_EMAIL_ON ? [] : ["partner-closing-today"],
);

/** True when the template is one the email channel actually sends. */
export function emailTemplateIsSent(template: string): boolean {
  return !TEMPLATES_NOT_SENT_YET.has(template);
}

export function notificationTypeToTemplate(type: string): string | null {
  return NOTIFICATION_TYPE_CONFIG[type]?.template ?? null;
}

export function inAppPreferenceKey(type: string): keyof NotificationPreference | null {
  return NOTIFICATION_TYPE_CONFIG[type]?.inApp ?? null;
}

export function pushPreferenceKey(type: string): keyof NotificationPreference | null {
  return NOTIFICATION_TYPE_CONFIG[type]?.push ?? null;
}

/**
 * Email preference keys whose notification types all have no email template, so switching
 * them on or off changes nothing. Sorted, for comparing with the shared list.
 */
export function emailPreferenceKeysWithoutTemplate(): (keyof NotificationPreference)[] {
  const keys = new Set<keyof NotificationPreference>();
  const templated = new Set<keyof NotificationPreference>();
  for (const config of Object.values(NOTIFICATION_TYPE_CONFIG)) {
    if (!config.email) continue;
    keys.add(config.email);
    if (config.template && emailTemplateIsSent(config.template)) templated.add(config.email);
  }
  return [...keys].filter((key) => !templated.has(key)).sort();
}
