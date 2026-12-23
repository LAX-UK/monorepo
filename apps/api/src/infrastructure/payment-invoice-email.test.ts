import { type EmailEnqueueInput, type TemplateName, renderEmail } from "@auction/email";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import type { NotificationPayload } from "../services/interfaces/notification-channel.js";
import { EmailNotificationChannel } from "./email-notification.channel.js";
import type {
  PaymentInvoiceDetails,
  PaymentInvoiceLookup,
  PaymentInvoiceRequest,
} from "./payment-invoice-details.reader.js";

const USER_ID = "2f1c1a1e-7a0e-4c53-9d0b-6f1a2b3c4d5e";
const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const ACCOUNT_ID = "5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a";
const WEB = "https://test.lax.bid";
const ADDRESS_BOOK = "https://account.test.lax.bid/account/profile#addresses";
const NOW = new Date("2026-11-11T12:00:00Z");

const BILL_TO_WITH_ADDRESS: NonNullable<PaymentInvoiceDetails["billTo"]> = {
  kind: "organisation",
  billToName: "Northbank Ltd",
  addressLines: ["1 High St", "London EC1A 1AA", "United Kingdom"],
  vatLine: "VAT: GB123456789",
  addressIncomplete: false,
  poReference: "PO-4471",
};

const BILL_TO_WITHOUT_ADDRESS: NonNullable<PaymentInvoiceDetails["billTo"]> = {
  kind: "individual",
  billToName: "Ada Lovelace",
  addressLines: [],
  vatLine: null,
  addressIncomplete: true,
  poReference: null,
};

function details(overrides: Partial<PaymentInvoiceDetails> = {}): PaymentInvoiceDetails {
  return {
    viewer: "payer",
    accountName: "Northbank Ltd",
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
    payWith: { card: true, bankTransfer: true, checkedFirst: false },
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

async function sentInvoice(
  lookup: PaymentInvoiceLookup,
  payload = notice(),
  asked: PaymentInvoiceRequest[] = [],
) {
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
    {
      forPayment: async (request) => {
        asked.push(request);
        return lookup;
      },
      dueAtForLot: async () => null,
    },
    ADDRESS_BOOK,
    () => NOW,
  );
  await channel.send(USER_ID, payload);
  const [message] = enqueued;
  if (!message) return { message, vars: null, rendered: null, enqueued };
  const rendered = await renderEmail("payment-invoice", message.vars as never);
  return { message, vars: message.vars as Record<string, unknown>, rendered, enqueued };
}

const ready = (found: PaymentInvoiceDetails): PaymentInvoiceLookup => ({
  kind: "ready",
  details: found,
});

async function html(found: PaymentInvoiceDetails, payload = notice()) {
  const sent = await sentInvoice(ready(found), payload);
  if (!sent.rendered) throw new Error("nothing was sent");
  return sent.rendered;
}

describe("the payment-due email for a payer: bill-to", () => {
  it("shows the buyer account's name, address, VAT number and PO reference", async () => {
    const rendered = await html(details());
    for (const text of [
      "Northbank Ltd",
      "1 High St",
      "London EC1A 1AA",
      "VAT: GB123456789",
      "PO-4471",
    ]) {
      expect(rendered.html).toContain(text);
      expect(rendered.text).toContain(text);
    }
    expect(rendered.html).not.toContain("ops notified");
    expect(rendered.html).not.toContain("Add a billing address");
  });

  it("asks a person with no address to add one, and says no one was told", async () => {
    const rendered = await html(details({ billTo: BILL_TO_WITHOUT_ADDRESS }));
    expect(rendered.html).toContain("Ada Lovelace");
    expect(rendered.html).toContain("Add a billing address");
    expect(rendered.html).toContain(ADDRESS_BOOK);
    expect(rendered.html).not.toContain("ops notified");
    expect(rendered.text).not.toContain("ops notified");
  });

  it("sends an organisation with no address to its invoice details, in that account", async () => {
    const rendered = await html(
      details({ billTo: { ...BILL_TO_WITH_ADDRESS, addressLines: [], addressIncomplete: true } }),
    );
    expect(rendered.html).toContain(
      `${WEB}/organisation?account=${ACCOUNT_ID}#invoice-details-heading`,
    );
  });
});

describe("the payment-due email for a member who is only told about the purchase", () => {
  // The reader leaves these out for such a member; the email also drops them if they arrive.
  const informed = details({
    viewer: "informed",
    billTo: BILL_TO_WITH_ADDRESS,
    number: "LAX-BID-000123",
  });

  it("carries no address, VAT number, PO reference or invoice number", async () => {
    const rendered = await html(informed);
    for (const text of [
      "1 High St",
      "London EC1A 1AA",
      "VAT: GB123456789",
      "PO-4471",
      "LAX-BID-000123",
      "Bill to",
      "Add a billing address",
    ]) {
      expect(rendered.html).not.toContain(text);
      expect(rendered.text).not.toContain(text);
    }
  });

  it("shows the lot, its lines and the total, says who pays and offers the purchase", async () => {
    const rendered = await html(informed);
    for (const text of ["Lot 12 · Blue Vase", "Hammer price", "£1,200.00", "£1,543.20"]) {
      expect(rendered.html).toContain(text);
    }
    expect(rendered.html).toContain("Northbank Ltd is paying for your purchase");
    expect(rendered.html).toContain("We&#x27;re letting you know because you won this lot.");
    expect(rendered.html).not.toContain("Payment is due");
    expect(rendered.html).not.toContain("copied");
    expect(rendered.html).toContain("View purchase");
    expect(rendered.html).not.toContain("View invoice and pay");
    expect(rendered.text).not.toContain("Pay by");
  });

  it("asks the reader for the member's own view, and the billing inbox for the payer's", async () => {
    const asked: PaymentInvoiceRequest[] = [];
    await sentInvoice(ready(informed), notice(), asked);
    expect(asked).toEqual([
      {
        paymentId: "pay-1",
        lotId: LOT_ID,
        buyerLegalEntityId: ACCOUNT_ID,
        recipientUserId: USER_ID,
      },
    ]);
  });
});

describe("the payment-due email's figures", () => {
  it("lists the lot and each stored line with the stored total, as the invoice PDF formats them", async () => {
    const sent = await sentInvoice(ready(details()));
    const rendered = sent.rendered;
    if (!rendered) throw new Error("nothing was sent");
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
    expect(rendered.subject).toBe("Payment due for Lot 12 · Blue Vase");
    expect(rendered.html).toContain("Total to pay");
  });

  it("states the total in the preview and the total card only, not in the intro", async () => {
    const rendered = await html(details());
    expect(rendered.html).not.toContain("The total is");
    expect(rendered.text).not.toContain("The total is");
  });

  it("shows only the lot and the total when the lines were left out", async () => {
    const rendered = await html(details({ lines: [] }));
    expect(rendered.html).toContain("Lot 12 · Blue Vase");
    expect(rendered.html).toContain("£1,543.20");
    expect(rendered.html).not.toContain("Hammer price");
  });

  it("shows the invoice's own number once it exists, and a plain headline until then", async () => {
    const issued = await html(details());
    expect(issued.html).toContain("LAX-BID-000123");
    expect(issued.html).toContain("Your invoice is ready");
    expect(issued.html).not.toContain("PAY-");
    const pending = await html(details({ number: null }));
    expect(pending.html).toContain("Payment is due");
    expect(pending.html).not.toContain("Your invoice is ready");
    expect(pending.html).not.toContain("PAY-");
  });

  it("invents nothing when the invoice is not there: nothing is sent", async () => {
    const sent = await sentInvoice({ kind: "skip", reason: "voided" });
    expect(sent.enqueued).toEqual([]);
  });

  it("asks the reader about a notice that names no payment, which sends nothing", async () => {
    const asked: PaymentInvoiceRequest[] = [];
    const withoutPayment: NotificationPayload = { ...notice(), meta: { lotTitle: "Blue Vase" } };
    const sent = await sentInvoice({ kind: "skip", reason: "missing" }, withoutPayment, asked);
    expect(asked[0]).toMatchObject({ paymentId: null, lotId: LOT_ID });
    expect(sent.enqueued).toEqual([]);
  });
});

describe("the payment-due email's due date and ways to pay", () => {
  it("gives the due moment in London time with the zone", async () => {
    const rendered = await html(details());
    expect(rendered.html).toContain("Wed 18 Nov, 23:59 GMT");
  });

  it("offers card and bank transfer when both are open", async () => {
    const rendered = await html(details());
    expect(rendered.text).toContain("Pay by card (Visa, Mastercard, Amex) or UK bank transfer.");
  });

  it("offers bank transfer only for a total over the card limit", async () => {
    const rendered = await html(
      details({ payWith: { card: false, bankTransfer: true, checkedFirst: false } }),
    );
    expect(rendered.text).toContain("Pay by UK bank transfer.");
    expect(rendered.text).not.toContain("card");
  });

  it("says high-value payments are checked first when they are", async () => {
    const rendered = await html(
      details({ payWith: { card: false, bankTransfer: true, checkedFirst: true } }),
    );
    expect(rendered.text).toContain("High-value payments are checked by our finance team first.");
  });

  it("leaves the sentence out when neither method is open", async () => {
    const rendered = await html(
      details({ payWith: { card: false, bankTransfer: false, checkedFirst: false } }),
    );
    expect(rendered.text).not.toContain("Pay by");
  });
});

describe("the payment-due email's link", () => {
  const purchase = `${WEB}/purchases/${LOT_ID}?account=${ACCOUNT_ID}`;

  it("opens the purchase when the payment has no checkout link", async () => {
    const { vars } = await sentInvoice(ready(details()));
    expect(vars).toMatchObject({ invoiceUrl: purchase });
  });

  it("opens the same purchase page when the payment has a checkout link", async () => {
    const { vars } = await sentInvoice(
      ready(details()),
      notice({ invoiceUrl: "https://checkout.example/session" }),
    );
    expect(vars).toMatchObject({ invoiceUrl: purchase });
  });
});

describe("the payment-due email's footer", () => {
  it("names London Auction Xchange Ltd, the company behind Bid", async () => {
    const rendered = await html(details());
    expect(rendered.html).toContain("London Auction Xchange");
    expect(rendered.text).toContain("London Auction Xchange");
  });
});
