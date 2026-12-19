import type { Database } from "@auction/db";
import type { EmailSuppressionReason } from "@auction/db/schema";
import { ERASED_ENQUIRY } from "@auction/domain";
import { PostmarkEmailService, emailHash } from "@auction/email";
import type {
  IEnquiryReplyRepository,
  ITransactionRunner,
  OutboundReplyDelivery,
  ThreadMessageRecord,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { InMemoryMarketingEnquiries } from "../../testing/in-memory-marketing-enquiries.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import { EnquiryReplyAddresses } from "./enquiry-reply-address.js";
import { EnquiryReplyStatusService } from "./enquiry-reply-status.service.js";
import { EnquiryReplyService } from "./enquiry-reply.service.js";

/**
 * "Try again" is offered by `EnquiryReplyStatusService` and done by `EnquiryReplyService.retry`
 * over the real `retryFailedInTransaction`. One table of cases goes through both: they must
 * agree on every one, so the button can never promise what the endpoint refuses (or the reverse).
 */

const NOW = new Date("2026-12-12T11:00:00.000Z");
const EMAIL = "alex@example.com";
const MESSAGE_ID = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
const OUTBOX_ID = "o-1";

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

/** The outbox row as the database holds it. */
type Row = {
  status: "pending" | "sending" | "sent" | "failed" | "suppressed";
  template: string;
  toEmailHash: string;
  toSnapshot: string | null;
  messageId: string | null;
};

type Case = {
  name: string;
  row?: Partial<Row>;
  suppression?: EmailSuppressionReason;
  viewer?: EnquiryStaffViewer;
  enquiry?: "closed" | "erased";
  addresses?: Pick<EnquiryReplyAddresses, "addressFor" | "match">;
  retryable: boolean;
};

const CASES: Case[] = [
  { name: "a failed email the provider never accepted", retryable: true },
  { name: "provider accepted it", row: { messageId: "pm-1" }, retryable: false },
  { name: "content purged", row: { toSnapshot: null }, retryable: false },
  { name: "another template", row: { template: "bid-enquiry-received" }, retryable: false },
  {
    name: "queued for another address",
    row: { toEmailHash: emailHash("other@example.com") },
    retryable: false,
  },
  { name: "hard bounce since", suppression: "hard_bounce", retryable: false },
  { name: "complaint since", suppression: "complaint", retryable: false },
  { name: "blocked by hand", suppression: "manual", retryable: false },
  { name: "soft bounce threshold", suppression: "soft_bounce_threshold", retryable: false },
  { name: "optional-mail opt-out", suppression: "unsubscribe", retryable: true },
  { name: "marketing opt-out", suppression: "unsubscribed_marketing", retryable: true },
  { name: "already sent", row: { status: "sent" }, retryable: false },
  { name: "suppressed row", row: { status: "suppressed" }, retryable: false },
  { name: "queued", row: { status: "pending" }, retryable: false },
  { name: "being sent", row: { status: "sending" }, retryable: false },
  { name: "viewer may not reply", viewer: { ...staff, canReply: false }, retryable: false },
  { name: "enquiry closed", enquiry: "closed", retryable: false },
  { name: "enquiry erased", enquiry: "erased", retryable: false },
  {
    name: "thread address no longer checks out",
    addresses: {
      addressFor: addresses.addressFor.bind(addresses),
      match: () => ({ kind: "invalid" as const }),
    },
    retryable: false,
  },
];

/** A transaction that answers the two reads `retryFailedInTransaction` makes, over one row. */
function fakeTransaction(row: Row, suppression: EmailSuppressionReason | undefined): Database {
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          for: () => ({ limit: async () => [row] }),
          limit: async () => (suppression ? [{ reason: suppression }] : []),
        }),
      }),
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  };
  return tx as unknown as Database;
}

async function run(c: Case) {
  const row: Row = {
    status: "failed",
    template: "bid-enquiry-reply",
    toEmailHash: emailHash(EMAIL),
    toSnapshot: EMAIL,
    messageId: null,
    ...c.row,
  };
  const enquiries = new InMemoryMarketingEnquiries(() => NOW);
  const created = await enquiries.createInTransaction(
    {},
    {
      intent: "general",
      topic: "press",
      name: "Alex Morgan",
      email: EMAIL,
      message: "Is the frame original? Could I see it on Thursday?",
      marketingOptIn: false,
    },
  );
  const stored = enquiries.rows[0];
  if (!stored) throw new Error("enquiry not stored");
  if (c.enquiry === "closed") stored.status = "closed";
  if (c.enquiry === "erased") stored.email = ERASED_ENQUIRY.email;
  const enquiry = stored;
  const viewer = c.viewer ?? staff;
  const threadAddresses = c.addresses ?? addresses;

  // Offered: the status service, over the delivery facts of the same row.
  const delivery: OutboundReplyDelivery = {
    messageId: MESSAGE_ID,
    outboxId: OUTBOX_ID,
    sentByUserId: "cs-1",
    createdAt: NOW,
    body: "A reply.",
    outboxStatus: row.status,
    template: row.template,
    providerMessageId: row.messageId,
    toEmailHash: row.toEmailHash,
    contentRetained: row.toSnapshot !== null,
    eventTypes: [],
    suppressionReason: c.suppression ?? null,
  };
  const status = new EnquiryReplyStatusService({
    deliveries: {
      listOutbound: async () => [delivery],
      suppressionReasonFor: async () => c.suppression ?? null,
    },
    addresses: threadAddresses,
    users: { findById: async () => null },
  });
  const [view] = (await status.forEnquiry(viewer, enquiry)).staffReplies;

  // Done: the retry, with the real outbox rule over a fake transaction.
  const message: ThreadMessageRecord = {
    id: MESSAGE_ID,
    enquiryId: created.id,
    direction: "outbound",
    sentByUserId: "cs-1",
    outboxId: OUTBOX_ID,
    body: "Yes, it is original.",
  };
  const replies = {
    findMessageById: async () => message,
    findMessageByIdInTransaction: async () => message,
  } as unknown as IEnquiryReplyRepository;
  const events: IDomainEventSink = {
    publish: vi.fn().mockResolvedValue(undefined),
    withTx: () => events,
  };
  const tx = fakeTransaction(row, c.suppression);
  const transactionRunner: ITransactionRunner = {
    runInTransaction: ((fn: (t: Database) => Promise<unknown>) => fn(tx)) as never,
  };
  const service = new EnquiryReplyService({
    enquiries,
    replies,
    users: { findById: async () => null },
    outbox: new PostmarkEmailService({} as Database, { add: vi.fn() }),
    addresses: threadAddresses,
    rateLimits: {
      increment: async () => ({ allowed: true, remaining: 1 }),
      decrement: async () => undefined,
    },
    transactionRunner,
    events,
    webOrigin: "https://lax.example.test",
    log: { info: vi.fn() },
  });
  const result = await service.retry(viewer, { userId: viewer.userId }, enquiry.id, MESSAGE_ID);
  return { offered: view?.canRetry, requeued: result.ok && !result.replayed, result };
}

describe("Try again: the button and the endpoint agree", () => {
  for (const c of CASES) {
    it(`${c.name}: ${c.retryable ? "offered and done" : "neither offered nor done"}`, async () => {
      const { offered, requeued } = await run(c);
      expect({ offered, requeued }).toEqual({ offered: c.retryable, requeued: c.retryable });
    });
  }
});
