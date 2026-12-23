import type { EmailEnqueueInput, IEmailService, TemplateName } from "@auction/email";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import type { NotificationPayload } from "../services/interfaces/notification-channel.js";
import { EmailNotificationChannel } from "./email-notification.channel.js";
import type { PaymentInvoiceDetails } from "./payment-invoice-details.reader.js";

const USER_ID = "2f1c1a1e-7a0e-4c53-9d0b-6f1a2b3c4d5e";
const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const BASE_URL = "https://test.lax.bid/";

const CHANGE_ZONE_URL = "https://account.test.lax.bid/account/profile#time-zone";
const ADDRESS_BOOK_URL = "https://account.test.lax.bid/account/profile#addresses";
const NOW = new Date("2026-11-11T12:00:00Z");

const INVOICE_DETAILS: PaymentInvoiceDetails = {
  viewer: "payer",
  accountName: "Northbank Ltd",
  payWith: { card: true, bankTransfer: true, checkedFirst: false },
  number: "LAX-BID-000123",
  totalPence: 154_320,
  dueAt: new Date("2026-11-18T23:59:59Z"),
  lines: [
    { kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: 120_000 },
    { kind: "buyers_premium", label: "Buyer's premium", ratePercent: "25", amountPence: 30_000 },
    { kind: "vat_on_hammer", label: "VAT", ratePercent: "20", amountPence: 4_320 },
  ],
  lot: { title: "Blue Vase", lotNumber: 12 },
  billTo: {
    kind: "organisation",
    billToName: "Northbank Ltd",
    addressLines: ["1 High St", "London EC1A 1AA", "United Kingdom"],
    vatLine: "VAT: GB123456789",
    addressIncomplete: false,
    poReference: null,
  },
};

function setup(
  billingEmail: string | null = null,
  savedZone: string | null = null,
  details: PaymentInvoiceDetails = INVOICE_DETAILS,
  wonDueAt: Date | null = null,
) {
  const enqueued: EmailEnqueueInput<TemplateName>[] = [];
  const email: IEmailService = {
    async enqueue(input) {
      enqueued.push(input as EmailEnqueueInput<TemplateName>);
      return { outboxId: "3c2b1a09-8d7e-4f6a-9b5c-4d3e2f1a0b9c" };
    },
  };
  const users = {
    async findById() {
      return { id: USER_ID, email: "ada@example.com", name: "Ada" };
    },
  } as unknown as IUserRepository;
  const channel = new EmailNotificationChannel(
    email,
    users,
    BASE_URL,
    "7e6d5c4b-3a29-4180-9f8e-7d6c5b4a3921",
    {
      find: async () =>
        billingEmail ? { billingEmail, address: null, poReference: null, updatedAt: null } : null,
    },
    { zonesFor: async () => new Map(savedZone ? [[USER_ID, savedZone]] : []) },
    CHANGE_ZONE_URL,
    {
      forPayment: async () => ({ kind: "ready" as const, details }),
      dueAtForLot: async () => wonDueAt,
    },
    ADDRESS_BOOK_URL,
    () => NOW,
  );
  return { channel, enqueued };
}

const DUE_AT = new Date("2026-12-15T17:00:00Z");

function payload(overrides: Partial<NotificationPayload>): NotificationPayload {
  return {
    type: "payment_received",
    legalEntityId: null,
    title: "Payment received",
    message: 'Your payment for "Blue Vase" was recorded.',
    lotId: LOT_ID,
    meta: { lotTitle: "Blue Vase" },
    ...overrides,
  };
}

describe("EmailNotificationChannel outbid and won", () => {
  it("prints the formatted current bid, not the notification sentence", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "outbid",
        message: 'Another bidder placed a higher bid on "Blue Vase".',
        meta: { lotTitle: "Blue Vase", bidAmount: "1000.00" },
      }),
    );
    expect(enqueued[0]?.template).toBe("bid-outbid");
    expect(enqueued[0]?.vars).toMatchObject({ currentBid: "£1,000.00" });
    // Essential: no unsubscribe link (so no List-Unsubscribe header), a link to preferences.
    expect(enqueued[0]?.vars).not.toHaveProperty("unsubscribeUrl");
    expect(enqueued[0]?.vars).toMatchObject({ manageUrl: "https://test.lax.bid/settings#alerts" });
    expect(JSON.stringify(enqueued[0]?.vars)).not.toContain("higher bid");
  });

  it("tells the buyer when to pay, from the lot's invoice due date, on their own clock too", async () => {
    const { channel, enqueued } = setup(null, "Australia/Sydney", INVOICE_DETAILS, DUE_AT);
    await channel.send(USER_ID, payload({ type: "lot_won", legalEntityId: "acct-1" }));
    expect(enqueued[0]?.vars).toMatchObject({
      due: { official: "Tue 15 Dec, 17:00 GMT", local: expect.stringContaining("Sydney") },
      zoneNote: { city: "Sydney" },
    });
  });

  it("leaves the pay-by line out until the lot has an invoice", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, payload({ type: "lot_won", legalEntityId: "acct-1" }));
    expect(enqueued[0]?.template).toBe("lot-won");
    expect(enqueued[0]?.vars).not.toHaveProperty("due");
    expect(enqueued[0]?.vars).not.toHaveProperty("zoneNote");
  });

  it("leaves the amount out for an older outbid row that has no structured amount", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, payload({ type: "outbid", meta: { lotTitle: "Blue Vase" } }));
    expect(enqueued[0]?.vars).toMatchObject({ currentBid: null });
  });

  it("formats the won amounts and sends the buyer to checkout for that lot", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "lot_won",
        message: 'You won "Blue Vase". Complete payment from your portfolio when ready.',
        meta: {
          lotTitle: "Blue Vase",
          bidAmount: "1000.00",
          hammerPrice: "1000.00",
          totalDue: "1250.00",
        },
      }),
    );
    expect(enqueued[0]?.template).toBe("lot-won");
    expect(enqueued[0]?.vars).toMatchObject({
      winningBid: "£1,000.00",
      hammerPrice: "£1,000.00",
      totalDue: "£1,250.00",
      paymentUrl: `https://test.lax.bid/purchases/checkout/${LOT_ID}`,
    });
    expect(JSON.stringify(enqueued[0]?.vars)).not.toContain("portfolio");
    expect(enqueued[0]?.vars).not.toHaveProperty("unsubscribeUrl");
    expect(enqueued[0]?.vars).toMatchObject({ manageUrl: "https://test.lax.bid/settings#alerts" });
  });

  it("still links an unsubscribe on an optional email", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "lot_ended_seller",
        meta: { lotTitle: "Blue Vase", outcome: "sold", hammerPrice: "1000.00" },
      }),
    );
    expect(enqueued[0]?.vars).toHaveProperty("unsubscribeUrl");
  });

  it("points the unsubscribe link, which becomes the List-Unsubscribe header, at the one-click address", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "lot_ended_seller",
        meta: { lotTitle: "Blue Vase", outcome: "sold", hammerPrice: "1000.00" },
      }),
    );
    const url = new URL((enqueued[0]?.vars as { unsubscribeUrl: string }).unsubscribeUrl);
    expect(url.origin).toBe("https://test.lax.bid");
    expect(url.pathname).toBe("/unsubscribe/one-click");
    expect(url.searchParams.get("t")).toBeTruthy();
  });

  it("falls back to the outbox row's key so a retry cannot send the email twice", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "outbid",
        meta: { lotTitle: "Blue Vase", outboxIdempotencyKey: "outbid:lot-1:bid-1:user-prev" },
      }),
    );
    expect(enqueued[0]?.idempotencyKey).toBe("outbid:lot-1:bid-1:user-prev");
  });

  it("prefers the email's own key when the notice sets one", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "outbid",
        meta: { lotTitle: "Blue Vase", outboxIdempotencyKey: "a", emailIdempotencyKey: "b" },
      }),
    );
    expect(enqueued[0]?.idempotencyKey).toBe("b");
  });
});

describe("EmailNotificationChannel lot ended for the seller", () => {
  it("renders a sold notice with the formatted hammer price and a link to consignments", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "lot_ended_seller",
        meta: { lotTitle: "Blue Vase", outcome: "sold", hammerPrice: "1000.00" },
      }),
    );
    expect(enqueued[0]?.template).toBe("lot-ended-seller");
    expect(enqueued[0]?.vars).toMatchObject({
      outcome: "sold",
      hammerPrice: "£1,000.00",
      saleUrl: "https://test.lax.bid/selling/consignments",
    });
  });

  it("renders an unsold notice without a price", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({ type: "lot_ended_seller", meta: { lotTitle: "Blue Vase", outcome: "unsold" } }),
    );
    expect(enqueued[0]?.vars).toMatchObject({ outcome: "unsold", hammerPrice: null });
  });
});

describe("EmailNotificationChannel payment receipt", () => {
  it("formats the amount from structured metadata and links to the buyer's purchases", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({ meta: { lotTitle: "Blue Vase", audience: "buyer", amount: "1250.00" } }),
    );
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]?.template).toBe("payment-receipt");
    expect(enqueued[0]?.vars).toMatchObject({
      lotTitle: "Blue Vase",
      amount: "£1,250.00",
      receiptUrl: "https://test.lax.bid/purchases",
    });
  });

  it("never prints the notification sentence as the amount", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, payload({ meta: { lotTitle: "Blue Vase", audience: "buyer" } }));
    expect(enqueued[0]?.vars).toMatchObject({ amount: null });
    expect(JSON.stringify(enqueued[0]?.vars)).not.toContain("was recorded");
  });

  it("does not send the buyer's receipt to the seller's recipients", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        message: 'Payment of 1250.00 was recorded for "Blue Vase".',
        meta: { lotTitle: "Blue Vase", audience: "seller", amount: "1250.00" },
      }),
    );
    expect(enqueued).toHaveLength(0);
  });
});

describe("EmailNotificationChannel lot fulfilment", () => {
  it("sends the fulfilment update with the notice's own words, keyed once per step", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "lot_shipped",
        title: "Your lot is on its way",
        message: '"Blue Vase" has been sent with DHL. Tracking number: 123.',
        meta: { lotTitle: "Blue Vase", emailIdempotencyKey: "lot-fulfilment:lot-1:lot_shipped" },
      }),
    );
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]).toMatchObject({
      template: "lot-fulfilment-update",
      category: "transactional",
      idempotencyKey: "lot-fulfilment:lot-1:lot_shipped",
      vars: {
        lotTitle: "Blue Vase",
        heading: "Your lot is on its way",
        message: '"Blue Vase" has been sent with DHL. Tracking number: 123.',
        purchaseUrl: "https://test.lax.bid/purchases",
      },
    });
  });
});

const ORG_ID = "5d4c3b2a-1908-4f7e-8d6c-5b4a39281706";

function invoice(legalEntityId: string | null): NotificationPayload {
  return {
    type: "payment_due",
    legalEntityId,
    title: "Payment due",
    message: "GBP 1,250.00",
    lotId: LOT_ID,
    meta: { paymentId: "pay-1", amount: "GBP 1,250.00" },
  };
}

describe("EmailNotificationChannel invoices to the billing email", () => {
  it("sends the member their invoice and a copy to the organisation's billing email", async () => {
    const { channel, enqueued } = setup("accounts@northbank.example");
    await channel.send(USER_ID, invoice(ORG_ID));
    expect(enqueued.map((e) => [e.template, e.to])).toEqual([
      ["payment-invoice", "ada@example.com"],
      ["payment-invoice", "accounts@northbank.example"],
    ]);
    expect(enqueued[1]).toMatchObject({
      recipientResolution: "snapshot",
      idempotencyKey: `payment-invoice-billing:${ORG_ID}:pay-1`,
      vars: { invoiceNumber: "LAX-BID-000123" },
    });
    expect(enqueued[1]?.userId).toBeUndefined();
  });

  it("sends one copy when the billing email is the member's own", async () => {
    const { channel, enqueued } = setup("ADA@example.com");
    await channel.send(USER_ID, invoice(ORG_ID));
    expect(enqueued).toHaveLength(1);
  });

  it("sends only the member's copy with no billing email or no organisation", async () => {
    const none = setup(null);
    await none.channel.send(USER_ID, invoice(ORG_ID));
    expect(none.enqueued).toHaveLength(1);
    const personal = setup("accounts@northbank.example");
    await personal.channel.send(USER_ID, invoice(null));
    expect(personal.enqueued).toHaveLength(1);
  });
});

describe("EmailNotificationChannel payment reminders to the billing email", () => {
  it("copies each reminder step to the billing email once, as the invoice is", async () => {
    const { channel, enqueued } = setup("accounts@northbank.example");
    const reminder: NotificationPayload = {
      type: "payment_reminder",
      legalEntityId: ORG_ID,
      title: "Payment due today",
      message: "Payment due today",
      lotId: LOT_ID,
      meta: {
        paymentId: "pay-1",
        amount: "1250.00",
        dueDate: "8 November 2026",
        reminderStep: "due_day",
      },
    };
    await channel.send(USER_ID, reminder);
    expect(enqueued.map((e) => [e.template, e.to])).toEqual([
      ["payment-reminder", "ada@example.com"],
      ["payment-reminder", "accounts@northbank.example"],
    ]);
    expect(enqueued[1]).toMatchObject({
      recipientResolution: "snapshot",
      idempotencyKey: `payment-reminder-billing:${ORG_ID}:pay-1:due_day`,
    });
  });
});

describe("EmailNotificationChannel payment reminder item label", () => {
  const reminder = (meta: Record<string, unknown>): NotificationPayload => ({
    type: "payment_reminder",
    legalEntityId: null,
    title: "Payment due today",
    message: "Payment due today",
    meta: { paymentId: "pay-1", amount: "1250.00", dueDate: "8 November 2026", ...meta },
  });

  it("calls the item a work for a private sale deal, with no lot behind it", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, reminder({ reminderStep: "due_day", privateSale: true }));
    expect(enqueued[0]?.vars).toMatchObject({ itemLabel: "Work" });
  });

  it("leaves a lot's reminder as it was", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, reminder({ reminderStep: "due_day" }));
    expect(enqueued[0]?.vars).not.toHaveProperty("itemLabel");
  });
});

describe("EmailNotificationChannel watched-lot reminder", () => {
  it("prints the person's note and the close, with an unsubscribe for this switch only", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, {
      type: "watchlist_reminder",
      legalEntityId: null,
      title: 'Reminder: "Blue Vase"',
      message: "It closes in about an hour.",
      lotId: LOT_ID,
      meta: {
        lotTitle: "Blue Vase",
        watchedLotReminder: {
          kind: "hour_before_close",
          note: "Check the glaze",
          closesAt: "2026-11-26T18:00:00.000Z",
        },
      },
    });
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]).toMatchObject({
      template: "watched-lot-reminder",
      to: "ada@example.com",
      vars: {
        lotTitle: "Blue Vase",
        kind: "hour_before_close",
        note: "Check the glaze",
        closesAt: { official: "Thu 26 Nov, 18:00 GMT" },
      },
    });
    expect(enqueued[0]?.vars).not.toHaveProperty("zoneNote");
    const url = new URL((enqueued[0]?.vars as { unsubscribeUrl: string }).unsubscribeUrl);
    const body = JSON.parse(
      Buffer.from(url.searchParams.get("t")?.split(".")[0] ?? "", "base64url").toString(),
    );
    expect(body).toMatchObject({ scope: "type", notificationType: "watchlist_reminder" });
  });
});

describe("EmailNotificationChannel times on the recipient's clock", () => {
  const watched = (): NotificationPayload => ({
    type: "watchlist_reminder",
    legalEntityId: null,
    title: 'Reminder: "Blue Vase"',
    message: "It closes in about an hour.",
    lotId: LOT_ID,
    meta: {
      lotTitle: "Blue Vase",
      watchedLotReminder: {
        kind: "hour_before_close",
        note: null,
        // 18:00 in London, 05:00 the next day in Sydney.
        closesAt: "2026-11-12T18:00:00.000Z",
      },
    },
  });
  const reminder = (): NotificationPayload => ({
    type: "payment_reminder",
    legalEntityId: null,
    title: "Payment due today",
    message: "Payment due today",
    meta: {
      paymentId: "pay-1",
      amount: "1250.00",
      dueDate: "12 November 2026",
      dueAt: "2026-11-12T23:59:59.999Z",
      reminderStep: "due_day",
    },
  });

  it("shows the sale's clock first and a saved Sydney clock under it, on its own day", async () => {
    const { channel, enqueued } = setup(null, "Australia/Sydney");
    await channel.send(USER_ID, watched());
    expect(enqueued[0]?.vars).toMatchObject({
      closesAt: { official: "Thu 12 Nov, 18:00 GMT", local: "Fri 13 Nov, 05:00 in Sydney" },
      zoneNote: { city: "Sydney", changeUrl: CHANGE_ZONE_URL },
    });
  });

  it("names no day for a local time on the same day", async () => {
    const { channel, enqueued } = setup(null, "Africa/Cairo");
    await channel.send(USER_ID, watched());
    expect(enqueued[0]?.vars).toMatchObject({
      closesAt: { official: "Thu 12 Nov, 18:00 GMT", local: "20:00 in Cairo" },
      zoneNote: { city: "Cairo" },
    });
  });

  it("shows official only, and no footer, when the saved zone is London or there is none", async () => {
    for (const zone of [null, "Europe/London"]) {
      const { channel, enqueued } = setup(null, zone);
      await channel.send(USER_ID, watched());
      expect(enqueued[0]?.vars).toMatchObject({ closesAt: { official: "Thu 12 Nov, 18:00 GMT" } });
      expect(enqueued[0]?.vars).not.toHaveProperty("zoneNote");
      expect(JSON.stringify(enqueued[0]?.vars)).not.toContain("local");
    }
  });

  it("uses the sale's own zone as the official clock when it has one", async () => {
    const payload = watched();
    (payload.meta?.watchedLotReminder as { saleTimeZone?: string }).saleTimeZone =
      "America/New_York";
    const { channel, enqueued } = setup(null, "Australia/Sydney");
    await channel.send(USER_ID, payload);
    expect(enqueued[0]?.vars).toMatchObject({
      closesAt: { official: "Thu 12 Nov, 13:00 EST", local: "Fri 13 Nov, 05:00 in Sydney" },
    });
  });

  it("shows a payment's due moment as the end of the London day, then the local time", async () => {
    const { channel, enqueued } = setup(null, "Australia/Sydney");
    await channel.send(USER_ID, reminder());
    expect(enqueued[0]?.vars).toMatchObject({
      dueDate: "12 November 2026",
      due: { official: "Thu 12 Nov, 23:59 GMT", local: "Fri 13 Nov, 10:59 in Sydney" },
      zoneNote: { city: "Sydney" },
    });
  });

  it("gives the billing inbox official times only: it has no zone of its own", async () => {
    const { channel, enqueued } = setup("accounts@northbank.example", "Australia/Sydney");
    await channel.send(USER_ID, { ...reminder(), legalEntityId: ORG_ID });
    const billing = enqueued.find((message) => message.to === "accounts@northbank.example");
    expect(billing?.vars).toMatchObject({ due: { official: "Thu 12 Nov, 23:59 GMT" } });
    expect(billing?.vars).not.toHaveProperty("zoneNote");
    expect(JSON.stringify(billing?.vars)).not.toContain("Sydney");
  });
});

describe("EmailNotificationChannel payout bank change", () => {
  it("names the organisation and the new account, and links to payouts", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, {
      type: "payout_bank_changed",
      legalEntityId: ORG_ID,
      title: "The payout bank account for Northbank Gallery changed",
      message: "Payouts now go to the account ending 4242.",
      meta: { organisationName: "Northbank Gallery", bankLast4: "4242" },
    });
    expect(enqueued).toEqual([
      expect.objectContaining({
        template: "payout-bank-changed-notice",
        to: "ada@example.com",
        vars: {
          userName: "Ada",
          entityName: "Northbank Gallery",
          bankLast4: "4242",
          payoutsUrl: "https://test.lax.bid/organisation/payouts",
        },
      }),
    ]);
  });
});

describe("EmailNotificationChannel access requests", () => {
  it("emails a decider who asked, for what and why, linking to Team in that account", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, {
      type: "access_requested",
      legalEntityId: ORG_ID,
      title: "Someone asked for access",
      message: "Tom Whitfield asked for the buyer agent role.",
      meta: {
        organisationName: "Northbank Gallery",
        accessRequest: {
          requesterName: "Tom Whitfield",
          requested: "the buyer agent role",
          reason: "For the November sale.",
        },
      },
    });
    expect(enqueued).toEqual([
      expect.objectContaining({
        template: "access-requested-notice",
        vars: {
          recipientFirstName: "Ada",
          requesterName: "Tom Whitfield",
          entityName: "Northbank Gallery",
          requested: "the buyer agent role",
          reason: "For the November sale.",
          teamUrl: `https://test.lax.bid/team?account=${ORG_ID}`,
        },
      }),
    ]);
  });

  it("emails the requester the decision with the decider's note", async () => {
    const { channel, enqueued } = setup();
    await channel.send(USER_ID, {
      type: "access_request_decided",
      legalEntityId: ORG_ID,
      title: "Your access request was approved",
      message: "You now have the buyer agent role.",
      meta: {
        organisationName: "Northbank Gallery",
        accessRequest: {
          requesterName: "Ada",
          requested: "the buyer agent role",
          reason: null,
          approved: true,
          grantedRole: "buyer agent",
          note: "Welcome aboard.",
        },
      },
    });
    expect(enqueued[0]).toMatchObject({
      template: "access-request-decided-notice",
      vars: {
        approved: true,
        grantedRole: "buyer agent",
        note: "Welcome aboard.",
        workspaceUrl: `https://test.lax.bid/home?account=${ORG_ID}`,
      },
    });
  });
});

describe("EmailNotificationChannel payment reminders and buyer default notices", () => {
  it("sends the reminder with its step, the amount and a link to pay for the lot", async () => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "payment_reminder",
        meta: {
          lotTitle: "Blue Vase",
          amount: "1200.00",
          dueDate: "10 November 2026",
          reminderStep: "due_day",
          emailIdempotencyKey: "payment-reminder:pay-1:due_day",
        },
      }),
    );
    expect(enqueued[0]?.template).toBe("payment-reminder");
    expect(enqueued[0]?.idempotencyKey).toBe("payment-reminder:pay-1:due_day");
    expect(enqueued[0]?.vars).toMatchObject({
      step: "due_day",
      lotTitle: "Blue Vase",
      amount: "£1,200.00",
      dueDate: "10 November 2026",
      payUrl: `https://test.lax.bid/purchases/checkout/${LOT_ID}`,
    });
  });

  it.each([
    ["buyer", "https://test.lax.bid/purchases"],
    ["seller", "https://test.lax.bid/selling/consignments"],
  ] as const)("points the %s's notice at the right page", async (audience, url) => {
    const { channel, enqueued } = setup();
    await channel.send(
      USER_ID,
      payload({
        type: "buyer_default_notice",
        meta: {
          lotTitle: "Blue Vase",
          amount: "1200.00",
          audience,
          defaultOutcome: "returned_to_inventory",
          buyerRestricted: true,
        },
      }),
    );
    expect(enqueued[0]?.template).toBe("buyer-default-notice");
    expect(enqueued[0]?.vars).toMatchObject({ audience, actionUrl: url, buyerRestricted: true });
  });
});
