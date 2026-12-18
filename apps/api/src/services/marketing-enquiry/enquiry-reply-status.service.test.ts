import type { EmailSuppressionReason } from "@auction/db/schema";
import { emailHash, suppressionBlocksTemplate } from "@auction/email";
import type { OutboundReplyDelivery } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { InMemoryMarketingEnquiries } from "../../testing/in-memory-marketing-enquiries.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import { EnquiryReplyAddresses } from "./enquiry-reply-address.js";
import {
  type EnquiryReplyStatusDeps,
  EnquiryReplyStatusService,
} from "./enquiry-reply-status.service.js";
import { REPLY_TEMPLATE } from "./enquiry-reply.service.js";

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
  depsOver: {
    addresses?: EnquiryReplyStatusDeps["addresses"];
    /** Why the enquiry's address is suppressed now, by its hash. */
    suppression?: EmailSuppressionReason | null;
  } = {},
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
  const suppressionReasonFor = vi.fn(async (_hash: string) => depsOver.suppression ?? null);
  const base = new EnquiryReplyStatusService({
    deliveries: { listOutbound, suppressionReasonFor },
    addresses: depsOver.addresses ?? addresses,
    users: { findById: async () => ({ name: "Sam Carter" }) as never },
  });
  // Most tests read the replies; the facts about the thread are read with `thread`.
  const service = {
    forEnquiry: async (viewer: EnquiryStaffViewer, record: typeof enquiry) =>
      (await base.forEnquiry(viewer, record)).staffReplies,
    thread: (viewer: EnquiryStaffViewer, record: typeof enquiry) => base.forEnquiry(viewer, record),
  };
  return { service, enquiry, enquiries, listOutbound, suppressionReasonFor };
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
        reportedAsSpam: false,
        canRetry: true,
      },
    ]);
  });

  describe("reportedAsSpam", () => {
    const sent = { outboxStatus: "sent" as const, providerMessageId: "pm-1" };

    it("is true only for the reply whose own reports hold a complaint", async () => {
      const { service, enquiry } = await setup([
        delivery({ messageId: "a", ...sent, eventTypes: ["delivered"] }),
        delivery({ messageId: "b", ...sent, eventTypes: ["delivered", "open", "complaint"] }),
      ]);
      const views = await service.forEnquiry(staff, enquiry);
      expect(views.map((v) => [v.id, v.status, v.reportedAsSpam])).toEqual([
        ["a", "delivered", false],
        ["b", "delivered", true],
      ]);
    });

    it("stays false for a bounce of another email or a manual suppression", async () => {
      const { service, enquiry } = await setup([delivery({ ...sent, eventTypes: ["delivered"] })], {
        suppression: "hard_bounce",
      });
      expect((await service.thread(staff, enquiry)).replyAddressBlocked).toBe(true);
      expect((await service.forEnquiry(staff, enquiry))[0]?.reportedAsSpam).toBe(false);
    });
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
    const { service, enquiry } = await setup(
      [
        delivery({
          outboxStatus: "sent",
          providerMessageId: "pm-1",
          eventTypes: ["delivered", "complaint"],
          suppressionReason: "complaint",
        }),
      ],
      { suppression: "complaint" },
    );
    const thread = await service.thread(staff, enquiry);
    expect(thread.staffReplies[0]).toMatchObject({ status: "delivered", canRetry: false });
    expect(thread.replyAddressBlocked).toBe(true);
  });

  it("says the address is blocked before any reply was sent", async () => {
    const { service, enquiry, suppressionReasonFor } = await setup([], {
      suppression: "hard_bounce",
    });
    expect(await service.thread(staff, enquiry)).toMatchObject({
      staffReplies: [],
      replyAddressBlocked: true,
    });
    expect(suppressionReasonFor).toHaveBeenCalledWith(emailHash(EMAIL));
  });

  it("blocks the address by the rule the send applies: an unsubscribe stops optional mail only", async () => {
    const cases: [EmailSuppressionReason | null, boolean][] = [
      [null, false],
      ["hard_bounce", true],
      ["complaint", true],
      ["manual", true],
      ["unsubscribe", false],
      ["unsubscribed_marketing", false],
    ];
    for (const [reason, blocked] of cases) {
      const { service, enquiry } = await setup([], { suppression: reason });
      expect([reason, (await service.thread(staff, enquiry)).replyAddressBlocked]).toEqual([
        reason,
        blocked,
      ]);
      // The same rule the send path applies when it queues the email.
      expect(blocked).toBe(reason !== null && suppressionBlocksTemplate(reason, REPLY_TEMPLATE));
    }
  });

  it("returns the signature only to someone who may reply, with the first name and the team", async () => {
    const { service, enquiry } = await setup([]);
    expect(
      (await service.thread({ ...staff, signatureTeam: "Specialist" }, enquiry)).replySignature,
    ).toEqual({
      name: "Sam",
      team: "Specialist",
    });
    expect((await service.thread(staff, enquiry)).replySignature).toEqual({
      name: "Sam",
      team: "Client services",
    });
    expect((await service.thread(readOnly, enquiry)).replySignature).toBeNull();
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
