import { describe, expect, it, vi } from "vitest";
import { PostmarkEmailSender, postmarkMetadataUnsubscribeToken } from "./postmark-email.sender.js";

const sendEmail = vi.fn().mockResolvedValue({ MessageID: "m1" });
vi.mock("postmark", () => ({
  default: { ServerClient: vi.fn().mockImplementation(() => ({ sendEmail })) },
}));

describe("postmarkMetadataUnsubscribeToken", () => {
  it("returns the token query param when within Postmark metadata limits", () => {
    expect(postmarkMetadataUnsubscribeToken("https://lax.bid/unsubscribe?t=short-token")).toBe(
      "short-token",
    );
  });

  it("omits tokens longer than 80 characters", () => {
    const longToken = "x".repeat(81);
    expect(
      postmarkMetadataUnsubscribeToken(`https://lax.bid/unsubscribe?t=${longToken}`),
    ).toBeNull();
  });
});

describe("PostmarkEmailSender one-click unsubscribe", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "bid@lax.example",
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
  });
  const send = (vars: Record<string, unknown>) =>
    sender.send({
      outboxId: "o1",
      template: "alert-confirm",
      to: "ada@example.com",
      vars: { product: "bid", ...vars } as never,
      stream: "transactional",
      flaggedAddress: false,
    });

  it("puts the one-click address in List-Unsubscribe when the email names one", async () => {
    await send({
      confirmUrl: "https://lax.bid/alerts/confirm?t=a",
      expirationHours: 48,
      unsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
      listUnsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
    });
    expect(sendEmail.mock.calls.at(-1)?.[0].Headers).toEqual([
      { Name: "List-Unsubscribe", Value: "<https://lax.bid/alerts/unsubscribe?t=u>" },
      { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" },
    ]);
  });

  it("falls back to the unsubscribe link in the body", async () => {
    await send({
      confirmUrl: "https://lax.bid/alerts/confirm?t=a",
      expirationHours: 48,
      unsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
    });
    expect(sendEmail.mock.calls.at(-1)?.[0].Headers?.[0]?.Value).toBe(
      "<https://lax.bid/alerts/unsubscribe?t=u>",
    );
  });
});

describe("PostmarkEmailSender essential mail", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "bid@lax.example",
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
  });

  it.each(["bid-outbid", "lot-won"] as const)(
    "sends no unsubscribe headers on the %s email",
    async (template) => {
      await sender.send({
        outboxId: "o1",
        template,
        to: "ada@example.com",
        vars: {
          lotTitle: "Vase",
          lotUrl: "https://lax.bid/lots/1",
          manageUrl: "https://lax.bid/settings#alerts",
        } as never,
        stream: "transactional",
        flaggedAddress: false,
      });
      expect(sendEmail.mock.calls.at(-1)?.[0].Headers).toBeUndefined();
    },
  );

  it("still sends them on an optional email", async () => {
    await sender.send({
      outboxId: "o1",
      template: "lot-ended-seller",
      to: "ada@example.com",
      vars: {
        lotTitle: "Vase",
        lotUrl: "https://lax.bid/lots/1",
        outcome: "sold",
        unsubscribeUrl: "https://lax.bid/unsubscribe/one-click?t=u",
      } as never,
      stream: "transactional",
      flaggedAddress: false,
    });
    expect(sendEmail.mock.calls.at(-1)?.[0].Headers).toEqual([
      { Name: "List-Unsubscribe", Value: "<https://lax.bid/unsubscribe/one-click?t=u>" },
      { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" },
    ]);
  });
});

describe("PostmarkEmailSender From by product", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "LAX <no-reply@mail.lax.bid>",
    fromByProduct: { bid: "alerts@mail.lax.bid", shop: "alerts@mail.lax.art" },
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
  });
  const sendAs = (product: "bid" | "shop" | "art") =>
    sender.send({
      outboxId: "o1",
      template: "alert-digest",
      to: "ada@example.com",
      vars: {
        product,
        subject: "New sale",
        title: "A new sale",
        dateLabel: "Wednesday 4 November",
        groups: [],
        reason: "You asked for alerts.",
        unsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
        listUnsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
        stopLabel: "Stop these emails",
      } as never,
      stream: "broadcast",
      flaggedAddress: false,
    });

  it("sends each product's mail from its own name and address", async () => {
    await sendAs("bid");
    expect(sendEmail.mock.calls.at(-1)?.[0].From).toBe("lax bid <alerts@mail.lax.bid>");
    await sendAs("shop");
    expect(sendEmail.mock.calls.at(-1)?.[0].From).toBe("lax shop <alerts@mail.lax.art>");
  });

  it("uses the stream the email asked for", async () => {
    await sendAs("bid");
    expect(sendEmail.mock.calls.at(-1)?.[0].MessageStream).toBe("broadcast");
  });

  it("falls back to EMAIL_FROM for a product with no entry", async () => {
    await sendAs("art");
    expect(sendEmail.mock.calls.at(-1)?.[0].From).toBe("LAX <no-reply@mail.lax.bid>");
  });
});

describe("PostmarkEmailSender calendar attachment", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "bid@lax.example",
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
  });
  const visit = {
    userName: "Maya",
    reference: "COL-4821",
    whenLabel: "Thu 12 Nov, 14:00\u201314:30 GMT",
    placeName: "London Art Exchange",
    address: "156 New Cavendish Street, London W1W 6YW",
    lots: ["Lot 12 \u00b7 Lowland Storm"],
    collectorName: "Maya Okafor",
    collectorIsOther: false,
    bookingUrl: "https://lax.bid/purchases",
  };

  it("attaches the calendar file with its method, so the mail client adds or removes the entry", async () => {
    await sender.send({
      outboxId: "o2",
      template: "collection-booked",
      to: "maya@example.com",
      vars: {
        ...visit,
        calendar: {
          filename: "collection-COL-4821.ics",
          method: "REQUEST",
          content: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
        },
      },
      stream: "transactional",
      flaggedAddress: false,
    });
    const message = sendEmail.mock.calls.at(-1)?.[0];
    expect(message.Subject).toBe("Collection booked: Thu 12 Nov, 14:00\u201314:30 GMT");
    expect(message.Attachments).toEqual([
      {
        Name: "collection-COL-4821.ics",
        Content: Buffer.from("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n").toString("base64"),
        ContentType: "text/calendar; method=REQUEST; charset=UTF-8",
        ContentID: null,
      },
    ]);
  });

  it("sends no attachment when the email has no calendar file", async () => {
    await sender.send({
      outboxId: "o3",
      template: "collection-booked",
      to: "maya@example.com",
      vars: visit,
      stream: "transactional",
      flaggedAddress: false,
    });
    expect(sendEmail.mock.calls.at(-1)?.[0].Attachments).toBeUndefined();
  });
});

describe("PostmarkEmailSender thread Reply-To", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "bid@lax.example",
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
    replyTo: "support@lax.example",
  });
  const send = (vars: Record<string, unknown>) =>
    sender.send({
      outboxId: "o2",
      template: "bid-enquiry-received",
      to: "ada@example.com",
      vars: {
        reference: "E-1042",
        kind: "general",
        replyBy: "2026-11-17T10:00:00Z",
        privacyUrl: "https://lax.bid/privacy",
        contactEmail: "hello@lax.bid",
        ...vars,
      } as never,
      stream: "transactional",
      flaggedAddress: false,
    });

  it("uses the thread's reply address over the sender-wide one", async () => {
    await send({ replyTo: "replies+abc-def@inbound.example.test" });
    expect(sendEmail.mock.calls.at(-1)?.[0].ReplyTo).toBe("replies+abc-def@inbound.example.test");
  });

  it("keeps the sender-wide Reply-To when the thread has none or the value is not an address", async () => {
    await send({});
    expect(sendEmail.mock.calls.at(-1)?.[0].ReplyTo).toBe("support@lax.example");
    await send({ replyTo: "x@y.test, attacker@z.test" });
    expect(sendEmail.mock.calls.at(-1)?.[0].ReplyTo).toBe("support@lax.example");
  });
});

describe("PostmarkEmailSender enquiry reply headers", () => {
  const sender = new PostmarkEmailSender({
    serverToken: "t",
    from: "bid@lax.example",
    fromByProduct: { bid: "lax bid <enquiries@mail.lax.example>" },
    transactionalStream: "outbound",
    broadcastStream: "broadcast",
    replyTo: "support@lax.example",
  });
  const send = (vars: Record<string, unknown> = {}) =>
    sender.send({
      outboxId: "o3",
      template: "bid-enquiry-reply",
      to: "ada@example.com",
      vars: {
        reference: "E-1042",
        recipientName: "Ada Example",
        body: "Thank you.",
        signatureName: "Sam",
        signatureTeam: "Client services",
        privacyUrl: "https://lax.bid/privacy",
        replyTo: "replies+abc-def@inbound.example.test",
        ...vars,
      } as never,
      stream: "transactional",
      flaggedAddress: false,
    });
  const sent = () => sendEmail.mock.calls.at(-1)?.[0];

  it("sends as lax bid on the transactional stream with the thread's Reply-To and no CC or BCC", async () => {
    await send();
    const message = sent();
    expect(message.From).toBe("lax bid <enquiries@mail.lax.example>");
    expect(message.To).toBe("ada@example.com");
    expect(message.ReplyTo).toBe("replies+abc-def@inbound.example.test");
    expect(message.MessageStream).toBe("outbound");
    expect(message.Subject).toBe("Re: Your enquiry (E-1042)");
    expect(message.Cc).toBeUndefined();
    expect(message.Bcc).toBeUndefined();
    expect(message.Headers).toBeUndefined();
  });

  it("sets In-Reply-To and References from well-formed ids, and no unsubscribe header", async () => {
    await send({
      inReplyTo: "<client-1@mail.example.com>",
      references: ["<ack@mtasv.net>", "<client-1@mail.example.com>"],
    });
    expect(sent().Headers).toEqual([
      { Name: "In-Reply-To", Value: "<client-1@mail.example.com>" },
      { Name: "References", Value: "<ack@mtasv.net> <client-1@mail.example.com>" },
    ]);
  });

  it("leaves out an In-Reply-To that could inject a header", async () => {
    for (const bad of [
      "<a@b.example>\r\nBcc: attacker@example.com",
      "<a@b.example>\nX-Evil: 1",
      "<a@b.example> <c@d.example>",
      "a@b.example",
      `<${"a".repeat(300)}@b.example>`,
    ]) {
      await send({ inReplyTo: bad });
      expect(sent().Headers).toBeUndefined();
    }
  });

  it("leaves out the whole References header when one id is bad or there are too many", async () => {
    await send({ references: ["<a@b.example>", "<c@d.example>\r\nBcc: x@example.com"] });
    expect(sent().Headers).toBeUndefined();
    await send({ references: Array.from({ length: 11 }, (_, i) => `<m${i}@b.example>`) });
    expect(sent().Headers).toBeUndefined();
    await send({ references: "<a@b.example>" });
    expect(sent().Headers).toBeUndefined();
  });

  it("fails the send when the thread's Reply-To is missing or not one address, never falling back", async () => {
    sendEmail.mockClear();
    for (const replyTo of [
      undefined,
      "",
      "x@y.test, attacker@z.test",
      "x@y.test;attacker@z.test",
      "Name <x@y.test>",
      "no-at-sign",
      "a@b.test\r\nBcc: x@y.test",
    ]) {
      await expect(send({ replyTo })).rejects.toMatchObject({
        name: "PermanentSendError",
        message: "enquiry_reply_thread_address_invalid",
      });
    }
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("never lets a request-shaped var add an address or header", async () => {
    await send({ cc: "x@example.com", bcc: "y@example.com", headers: [{ Name: "X", Value: "1" }] });
    const message = sent();
    expect(message.Cc).toBeUndefined();
    expect(message.Bcc).toBeUndefined();
    expect(message.Headers).toBeUndefined();
  });

  it("still sends unsubscribe headers for other mail beside threading headers", async () => {
    await sender.send({
      outboxId: "o4",
      template: "alert-confirm",
      to: "ada@example.com",
      vars: {
        product: "bid",
        confirmUrl: "https://lax.bid/alerts/confirm?t=a",
        expirationHours: 48,
        unsubscribeUrl: "https://lax.bid/alerts/unsubscribe?t=u",
        inReplyTo: "<a@b.example>",
      } as never,
      stream: "transactional",
      flaggedAddress: false,
    });
    expect(sent().Headers?.map((h: { Name: string }) => h.Name)).toEqual([
      "In-Reply-To",
      "List-Unsubscribe",
      "List-Unsubscribe-Post",
    ]);
  });
});
