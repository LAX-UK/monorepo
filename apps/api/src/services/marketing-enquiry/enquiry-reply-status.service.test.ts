import { emailHash } from "@auction/email";
import type { OutboundReplyDelivery } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { InMemoryMarketingEnquiries } from "../../testing/in-memory-marketing-enquiries.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import { EnquiryReplyAddresses } from "./enquiry-reply-address.js";
import {
  type EnquiryReplyStatusDeps,
  EnquiryReplyStatusService,
} from "./enquiry-reply-status.service.js";

const NOW = new Date("2026-12-12T11:00:00.000Z");
const EMAIL = "ada@example.com";

const addresses = new EnquiryReplyAddresses({
  baseAddress: "replies@inbound.example.test",
  secret: "a-test-secret-of-at-least-thirty-two-characters",
});
const staff: EnquiryStaffViewer = {
  userId: "cs-1",
  readsGeneral: true,
  readsPrivateSale: true,
  canAssign: true,
  canReply: true,
};
const readOnly: EnquiryStaffViewer = { ...staff, canReply: false };

const delivery = (over: Partial<OutboundReplyDelivery> = {}): OutboundReplyDelivery => ({
  messageId: "m-1",
  outboxId: "o-1",
  sentByUserId: "cs-1",
  createdAt: NOW,
  body: "Thursday at 2pm is booked.",
  outboxStatus: "failed",
  template: "bid-enquiry-reply",
  providerMessageId: null,
  toEmailHash: emailHash(EMAIL),
  contentRetained: true,
  eventTypes: [],
  suppressionReason: null,
  ...over,
});

async function setup(
  rows: OutboundReplyDelivery[],
  depsOver: { addresses?: EnquiryReplyStatusDeps["addresses"] } = {},
) {
  const enquiries = new InMemoryMarketingEnquiries(() => NOW);
  const enquiry = await enquiries.createInTransaction(
    {},
    {
      intent: "general",
      topic: "press",
      name: "Ada Lovelace",
      email: EMAIL,
      message: "A message that is long enough.",
      marketingOptIn: false,
    },
  );
  const listOutbound = vi.fn(async () => rows);
  const service = new EnquiryReplyStatusService({
    deliveries: { listOutbound },
    addresses: depsOver.addresses ?? addresses,
  });
  return { service, enquiry, enquiries, listOutbound };
}

describe("EnquiryReplyStatusService", () => {
  it("reads the text, the time, the status, whether the address is blocked and canRetry", async () => {
    const { service, enquiry } = await setup([delivery()]);
    expect(await service.forEnquiry(staff, enquiry)).toEqual([
      {
        id: "m-1",
        outboxId: "o-1",
        sentByUserId: "cs-1",
        sentAt: NOW.toISOString(),
        body: "Thursday at 2pm is booked.",
        status: "not_sent",
        addressBlocked: false,
        canRetry: true,
      },
    ]);
  });

  it("maps the outbox and the reports to the status, and keeps the order", async () => {
    const { service, enquiry } = await setup([
      delivery({ messageId: "a", outboxStatus: "pending" }),
      delivery({ messageId: "b", outboxStatus: "sent", providerMessageId: "pm-1" }),
      delivery({
        messageId: "c",
        outboxStatus: "sent",
        providerMessageId: "pm-2",
        eventTypes: ["delivered"],
      }),
      delivery({
        messageId: "d",
        outboxStatus: "sent",
        providerMessageId: "pm-3",
        eventTypes: ["bounce"],
      }),
      delivery({
        messageId: "e",
        outboxStatus: "sent",
        providerMessageId: "pm-4",
        eventTypes: ["soft_bounce"],
      }),
      delivery({ messageId: "f", outboxStatus: "suppressed" }),
    ]);
    const views = await service.forEnquiry(staff, enquiry);
    expect(views.map((v) => [v.id, v.status, v.canRetry])).toEqual([
      ["a", "sending", false],
      ["b", "sent", false],
      ["c", "delivered", false],
      ["d", "bounced", false],
      ["e", "delayed", false],
      ["f", "blocked", false],
    ]);
  });

  it("shows a failed email the provider accepted from its reports, never as Not sent", async () => {
    const { service, enquiry } = await setup([
      delivery({ messageId: "a", providerMessageId: "pm-1" }),
      delivery({ messageId: "b", providerMessageId: "pm-2", eventTypes: ["delivered"] }),
    ]);
    const views = await service.forEnquiry(staff, enquiry);
    expect(views.map((v) => [v.id, v.status, v.canRetry])).toEqual([
      ["a", "sent", false],
      ["b", "delivered", false],
    ]);
  });

  it("does not read anything for an enquiry with no replies", async () => {
    const { service, enquiry } = await setup([]);
    expect(await service.forEnquiry(staff, enquiry)).toEqual([]);
  });

  it("offers Try again on a failed email the provider never accepted, and only then", async () => {
    const cases: [Partial<OutboundReplyDelivery>, boolean][] = [
      [{}, true],
      // Postmark accepted it: a retry would send it twice.
      [{ providerMessageId: "pm-1" }, false],
      // The address bounced or complained since.
      [{ suppressionReason: "hard_bounce" }, false],
      [{ suppressionReason: "complaint" }, false],
      [{ suppressionReason: "manual" }, false],
      // An opt-out from optional mail does not stop an answer to the person.
      [{ suppressionReason: "unsubscribe" }, true],
      [{ suppressionReason: "unsubscribed_marketing" }, true],
      [{ contentRetained: false }, false],
      [{ toEmailHash: emailHash("other@example.com") }, false],
      [{ template: "bid-enquiry-received" }, false],
      [{ outboxId: null, outboxStatus: null }, false],
      [{ outboxStatus: "sent" }, false],
      [{ outboxStatus: "pending" }, false],
      [{ outboxStatus: "suppressed" }, false],
    ];
    for (const [change, expected] of cases) {
      const { service, enquiry } = await setup([delivery(change)]);
      const [view] = await service.forEnquiry(staff, enquiry);
      expect([JSON.stringify(change), view?.canRetry]).toEqual([JSON.stringify(change), expected]);
    }
  });

  it("says the address is blocked after a complaint although the reply stays Delivered", async () => {
    const { service, enquiry } = await setup([
      delivery({
        outboxStatus: "sent",
        providerMessageId: "pm-1",
        eventTypes: ["delivered", "complaint"],
        suppressionReason: "complaint",
      }),
    ]);
    expect((await service.forEnquiry(staff, enquiry))[0]).toMatchObject({
      status: "delivered",
      addressBlocked: true,
      canRetry: false,
    });
  });

  it("does not call the address blocked for an unsubscribe, which stops optional mail only", async () => {
    const { service, enquiry } = await setup([
      delivery({
        outboxStatus: "sent",
        providerMessageId: "pm-1",
        suppressionReason: "unsubscribe",
      }),
    ]);
    expect((await service.forEnquiry(staff, enquiry))[0]?.addressBlocked).toBe(false);
  });

  it("does not offer Try again to someone who may not reply", async () => {
    const { service, enquiry } = await setup([delivery()]);
    const [view] = await service.forEnquiry(readOnly, enquiry);
    expect(view).toMatchObject({ status: "not_sent", canRetry: false });
  });

  it("does not offer Try again on a closed or erased enquiry", async () => {
    const { service, enquiry } = await setup([delivery()]);
    expect((await service.forEnquiry(staff, { ...enquiry, status: "closed" }))[0]?.canRetry).toBe(
      false,
    );
    expect(
      (await service.forEnquiry(staff, { ...enquiry, email: "erased@erased.invalid" }))[0]
        ?.canRetry,
    ).toBe(false);
  });

  it("does not offer Try again when the thread's reply address no longer checks out", async () => {
    const broken: EnquiryReplyStatusDeps["addresses"] = {
      addressFor: addresses.addressFor.bind(addresses),
      match: () => ({ kind: "invalid" }),
    };
    const { service, enquiry } = await setup([delivery()], { addresses: broken });
    expect((await service.forEnquiry(staff, enquiry))[0]).toMatchObject({
      status: "not_sent",
      canRetry: false,
    });
  });
});
