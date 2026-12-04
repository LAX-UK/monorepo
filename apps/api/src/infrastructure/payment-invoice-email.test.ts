import { type EmailEnqueueInput, type TemplateName, renderEmail } from "@auction/email";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import type { NotificationPayload } from "../services/interfaces/notification-channel.js";
import { EmailNotificationChannel } from "./email-notification.channel.js";
import type { PaymentInvoiceDetails } from "./payment-invoice-details.reader.js";

const USER_ID = "2f1c1a1e-7a0e-4c53-9d0b-6f1a2b3c4d5e";
const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const ACCOUNT_ID = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";
const WEB = "https://test.lax.bid";
const ADDRESS_BOOK = "https://account.test.lax.bid/account/profile#addresses";
const NOW = new Date("2026-11-11T12:00:00Z");

const BILL_TO_WITH_ADDRESS: PaymentInvoiceDetails["billTo"] = {
  kind: "organisation",
  billToName: "Northbank Ltd",
  addressLines: ["1 High St", "London EC1A 1AA", "United Kingdom"],
  vatLine: "VAT: GB123456789",
  addressIncomplete: false,
  poReference: null,
};

const BILL_TO_WITHOUT_ADDRESS: PaymentInvoiceDetails["billTo"] = {
  kind: "individual",
  billToName: "Ada Lovelace",
  addressLines: [],
  vatLine: null,
  addressIncomplete: true,
  poReference: null,
};

function details(overrides: Partial<PaymentInvoiceDetails> = {}): PaymentInvoiceDetails {
  return {
    number: "LAX-BID-000123",
    totalPence: 154_320,
    dueAt: new Date("2026-11-18T23:59:59Z"),
    lines: [
      { kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: 120_000 },
      { kind: "buyers_premium", label: "Buyer's premium", ratePercent: "25", amountPence: 30_000 },
      { kind: "vat_on_hammer", label: "VAT", ratePercent: "20", amountPence: 4_320 },
    ],
    lot: { title: "Blue Vase", lotNumber: 12 },
    billTo: BILL_TO_WITH_ADDRESS,
    ...overrides,
  };
}

function notice(meta: NotificationPayload["meta"] = {}): NotificationPayload {
  return {
    type: "payment_due",
    legalEntityId: ACCOUNT_ID,
    title: "Payment due",
    message: "Complete payment of £1,543.20 for this lot.",
    lotId: LOT_ID,
    meta: { paymentId: "pay-1", amount: "1543.20", lotTitle: "Blue Vase", ...meta },
  };
}

async function sentInvoice(found: PaymentInvoiceDetails | null, payload = notice()) {
  const enqueued: EmailEnqueueInput<TemplateName>[] = [];
  const channel = new EmailNotificationChannel(
    {
      async enqueue(input) {
        enqueued.push(input as EmailEnqueueInput<TemplateName>);
        return { outboxId: "3c2b1a09-8d7e-4f6a-9b5c-4d3e2f1a0b9c" };
      },
    },
    {
      findById: async () => ({ id: USER_ID, email: "ada@example.com", name: "Ada" }),
    } as unknown as IUserRepository,
    `${WEB}/`,
    "7e6d5c4b-3a29-4180-9f8e-7d6c5b4a3921",
    { find: async () => null },
    { zonesFor: async () => new Map<string, string>() },
    "https://account.test.lax.bid/account/profile#time-zone",
    { forPayment: async () => found },
    ADDRESS_BOOK,
    () => NOW,
  );
  await channel.send(USER_ID, payload);
  const [message] = enqueued;
  const vars = message?.vars as never;
  const rendered = await renderEmail("payment-invoice", vars);
  return { message, vars: vars as Record<string, unknown>, rendered };
}

describe("the payment-due email's bill-to", () => {
  it("shows the buyer account's name, address and VAT number", async () => {
    const { rendered } = await sentInvoice(details());
    for (const text of ["Northbank Ltd", "1 High St", "London EC1A 1AA", "VAT: GB123456789"]) {
      expect(rendered.html).toContain(text);
      expect(rendered.text).toContain(text);
    }
    expect(rendered.html).not.toContain("ops notified");
    expect(rendered.html).not.toContain("Add a billing address");
  });

  it("asks a person with no address to add one, linking to their address book, and says no one was told", async () => {
    const { rendered } = await sentInvoice(details({ billTo: BILL_TO_WITHOUT_ADDRESS }));
    expect(rendered.html).toContain("Ada Lovelace");
    expect(rendered.html).toContain("Add a billing address");
    expect(rendered.html).toContain(ADDRESS_BOOK);
    expect(rendered.html).not.toContain("ops notified");
    expect(rendered.text).not.toContain("ops notified");
  });

  it("sends an organisation with no address to its invoice details, in that account", async () => {
    const { rendered } = await sentInvoice(
      details({ billTo: { ...BILL_TO_WITH_ADDRESS, addressLines: [], addressIncomplete: true } }),
    );
    expect(rendered.html).toContain(
      `${WEB}/organisation?account=${ACCOUNT_ID}#invoice-details-heading`,
    );
  });
});

describe("the payment-due email's figures", () => {
  it("lists the lot and each stored line with the stored total, as the invoice PDF formats them", async () => {
    const { rendered } = await sentInvoice(details());
    for (const text of [
      "Lot 12 · Blue Vase",
      "Hammer price",
      "£1,200.00",
      "Buyer&#x27;s premium",
      "£300.00",
      "VAT",
      "£43.20",
      "£1,543.20",
    ]) {
      expect(rendered.html).toContain(text);
    }
    expect(rendered.text).toContain("£1,543.20");
    expect(rendered.subject).toBe("Payment due for Lot 12 · Blue Vase");
  });

  it("shows the invoice's own number, and none when it has not been issued yet", async () => {
    const issued = await sentInvoice(details());
    expect(issued.rendered.html).toContain("LAX-BID-000123");
    expect(issued.rendered.html).not.toContain("PAY-");
    const pending = await sentInvoice(details({ number: null }));
    expect(pending.rendered.html).not.toContain("PAY-");
    expect(pending.rendered.html).not.toContain(">Invoice<");
  });

  it("falls back to the notice's own total when the stored invoice cannot be read", async () => {
    const { rendered, vars } = await sentInvoice(null);
    expect(vars).toMatchObject({ total: "£1,543.20" });
    expect(rendered.html).toContain("£1,543.20");
    expect(rendered.html).toContain("Add a billing address");
  });

  it("lists every lot of a multi-lot invoice", async () => {
    const rendered = await renderEmail("payment-invoice", {
      userName: "Ada",
      invoiceNumber: null,
      lots: [
        { title: "Lot 12 · Blue Vase", lines: [{ label: "Hammer price", amount: "£1,200.00" }] },
        { title: "Lot 14 · Red Chair", lines: [{ label: "Hammer price", amount: "£800.00" }] },
      ],
      total: "£2,000.00",
      invoiceUrl: `${WEB}/purchases/pay`,
      billTo: BILL_TO_WITH_ADDRESS,
      addBillingAddressUrl: ADDRESS_BOOK,
    });
    expect(rendered.html).toContain("Lot 12 · Blue Vase");
    expect(rendered.html).toContain("Lot 14 · Red Chair");
    expect(rendered.html).toContain("£2,000.00");
    expect(rendered.subject).toBe("Payment due for your lots");
  });
});

describe("the payment-due email's due date and ways to pay", () => {
  it("gives the due moment in London time with the zone, and how to pay", async () => {
    const { rendered } = await sentInvoice(details());
    expect(rendered.html).toContain("Wed 18 Nov, 23:59 GMT");
    expect(rendered.text).toContain("card");
    expect(rendered.text).toContain("bank transfer");
  });
});

describe("the payment-due email's link", () => {
  const purchase = `${WEB}/purchases/${LOT_ID}?account=${ACCOUNT_ID}`;

  it("opens the purchase when the payment has no checkout link", async () => {
    const { vars } = await sentInvoice(details());
    expect(vars).toMatchObject({ invoiceUrl: purchase });
  });

  it("opens the same purchase page when the payment has a checkout link", async () => {
    const { vars } = await sentInvoice(
      details(),
      notice({ invoiceUrl: "https://checkout.example/session" }),
    );
    expect(vars).toMatchObject({ invoiceUrl: purchase });
  });
});

describe("the payment-due email's footer", () => {
  it("names London Auction Xchange Ltd, the company behind Bid", async () => {
    const { rendered } = await sentInvoice(details());
    expect(rendered.html).toContain("London Auction Xchange");
    expect(rendered.text).toContain("London Auction Xchange");
  });
});
