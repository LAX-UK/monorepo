import { EMAIL_NOT_SENT_PREFERENCES } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  emailPreferenceKey,
  emailPreferenceKeysWithoutTemplate,
  inAppPreferenceKey,
  notificationTypeToTemplate,
  pushPreferenceKey,
  whatsappPreferenceKey,
} from "./notification-preference-keys.js";

/** All types from packages/db notification_type_check constraint. */
const NOTIFICATION_TYPES = [
  "outbid",
  "lot_cancelled",
  "lot_won",
  "lot_lost",
  "lot_ending_soon",
  "watchlist_starting",
  "watchlist_ending_soon",
  "payment_received",
  "payment_due",
  "lot_ended_seller",
  "kyc_resubmission_required",
  "submission_received_for_review",
  "submission_approved",
  "submission_rejected",
  "submission_converted",
  "submission_draft_reminder",
  "condition_report_ready",
  "condition_report_declined",
  "source_of_funds_documents_requested",
  "source_of_funds_approved",
  "source_of_funds_rejected",
  "lot_ready_for_collection",
  "lot_shipped",
  "lot_delivered",
  "delivery_quote_ready",
  "delivery_quote_declined",
  "payout_problem",
  "bid_refused_limit",
  "bid_amount_capped",
  "access_requested",
  "access_request_decided",
  "watchlist_reminder",
  "payment_reminder",
  "buyer_default_notice",
] as const;

type ExpectedRow = {
  email: ReturnType<typeof emailPreferenceKey>;
  whatsapp: ReturnType<typeof whatsappPreferenceKey>;
  inApp: ReturnType<typeof inAppPreferenceKey>;
  push: ReturnType<typeof pushPreferenceKey>;
  template: ReturnType<typeof notificationTypeToTemplate>;
};

const EXPECTED: Record<(typeof NOTIFICATION_TYPES)[number], ExpectedRow> = {
  outbid: {
    email: "outbidEmail",
    whatsapp: "outbidWhatsapp",
    inApp: "outbidInApp",
    push: "outbidPush",
    template: "bid-outbid",
  },
  lot_cancelled: {
    email: "outbidEmail",
    whatsapp: "outbidWhatsapp",
    inApp: "outbidInApp",
    push: "outbidPush",
    template: null,
  },
  lot_won: {
    email: "wonEmail",
    whatsapp: "wonWhatsapp",
    inApp: "wonInApp",
    push: "wonPush",
    template: "lot-won",
  },
  lot_lost: {
    email: "lostEmail",
    whatsapp: "lostWhatsapp",
    inApp: "lostInApp",
    push: null,
    template: null,
  },
  lot_ending_soon: {
    email: "endingSoonEmail",
    whatsapp: "endingSoonWhatsapp",
    inApp: "endingSoonInApp",
    push: "endingSoonPush",
    template: "lot-closing-soon",
  },
  watchlist_starting: {
    email: "watchlistEmail",
    whatsapp: "watchlistWhatsapp",
    inApp: "watchlistInApp",
    push: null,
    template: null,
  },
  watchlist_ending_soon: {
    email: "endingSoonEmail",
    whatsapp: "endingSoonWhatsapp",
    inApp: "endingSoonInApp",
    push: "endingSoonPush",
    template: "lot-closing-soon",
  },
  payment_received: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "payment-receipt",
  },
  payment_due: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "payment-invoice",
  },
  payment_reminder: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "payment-reminder",
  },
  buyer_default_notice: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "buyer-default-notice",
  },
  lot_ready_for_collection: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "lot-fulfilment-update",
  },
  lot_shipped: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "lot-fulfilment-update",
  },
  lot_delivered: {
    email: "paymentEmail",
    whatsapp: "paymentWhatsapp",
    inApp: "paymentInApp",
    push: null,
    template: "lot-fulfilment-update",
  },
  delivery_quote_ready: {
    email: "paymentEmail",
    whatsapp: null,
    inApp: "paymentInApp",
    push: null,
    template: "lot-fulfilment-update",
  },
  delivery_quote_declined: {
    email: "paymentEmail",
    whatsapp: null,
    inApp: "paymentInApp",
    push: null,
    template: "lot-fulfilment-update",
  },
  payout_problem: {
    email: "paymentEmail",
    whatsapp: null,
    inApp: "paymentInApp",
    push: null,
    template: null,
  },
  access_requested: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: "access-requested-notice",
  },
  access_request_decided: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: "access-request-decided-notice",
  },
  artist_lots_listed: {
    email: null,
    whatsapp: null,
    inApp: "artistAlertsInApp",
    push: null,
    template: null,
  },
  search_lots_listed: {
    email: null,
    whatsapp: null,
    inApp: "searchAlertsInApp",
    push: null,
    template: null,
  },
  watchlist_reminder: {
    email: "watchlistEmail",
    whatsapp: null,
    inApp: "watchlistInApp",
    push: null,
    template: "watched-lot-reminder",
  },
  bid_refused_limit: {
    email: null,
    whatsapp: null,
    inApp: "outbidInApp",
    push: null,
    template: null,
  },
  bid_amount_capped: {
    email: null,
    whatsapp: null,
    inApp: "outbidInApp",
    push: null,
    template: null,
  },
  lot_ended_seller: {
    email: "lotEndedSellerEmail",
    whatsapp: "lotEndedSellerWhatsapp",
    inApp: null,
    push: null,
    template: "lot-ended-seller",
  },
  kyc_resubmission_required: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  submission_received_for_review: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  submission_approved: {
    email: "submissionUpdatesEmail",
    whatsapp: null,
    inApp: null,
    push: "submissionUpdatesPush",
    template: "submission-approved",
  },
  submission_rejected: {
    email: "submissionUpdatesEmail",
    whatsapp: null,
    inApp: null,
    push: "submissionUpdatesPush",
    template: "submission-rejected",
  },
  submission_converted: {
    email: "submissionUpdatesEmail",
    whatsapp: null,
    inApp: null,
    push: "submissionUpdatesPush",
    template: "submission-converted",
  },
  submission_draft_reminder: {
    email: "submissionUpdatesEmail",
    whatsapp: null,
    inApp: null,
    push: "submissionUpdatesPush",
    template: "submission-draft-reminder",
  },
  condition_report_ready: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  condition_report_declined: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  source_of_funds_documents_requested: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  source_of_funds_approved: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
  source_of_funds_rejected: {
    email: null,
    whatsapp: null,
    inApp: null,
    push: null,
    template: null,
  },
};

describe("notification-preference-keys", () => {
  it.each(NOTIFICATION_TYPES)("maps %s consistently across all channels", (type) => {
    const row = EXPECTED[type];
    expect(emailPreferenceKey(type)).toBe(row.email);
    expect(whatsappPreferenceKey(type)).toBe(row.whatsapp);
    expect(inAppPreferenceKey(type)).toBe(row.inApp);
    expect(pushPreferenceKey(type)).toBe(row.push);
    expect(notificationTypeToTemplate(type)).toBe(row.template);
  });

  it("returns null for unknown types", () => {
    expect(emailPreferenceKey("not_a_real_type")).toBeNull();
    expect(whatsappPreferenceKey("not_a_real_type")).toBeNull();
    expect(inAppPreferenceKey("not_a_real_type")).toBeNull();
    expect(pushPreferenceKey("not_a_real_type")).toBeNull();
    expect(notificationTypeToTemplate("not_a_real_type")).toBeNull();
  });
});

describe("email switches with no email behind them", () => {
  it("are exactly the lost email: closing soon is sent", () => {
    expect(emailPreferenceKeysWithoutTemplate()).toEqual(["lostEmail"]);
  });

  it("match the list settings use to say Not sent by email", () => {
    expect([...EMAIL_NOT_SENT_PREFERENCES].sort()).toEqual(emailPreferenceKeysWithoutTemplate());
  });
});
