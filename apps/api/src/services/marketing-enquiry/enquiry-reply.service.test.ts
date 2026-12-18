import { ERASED_ENQUIRY } from "@auction/domain";
import type {
  IEnquiryReplyRepository,
  ITransactionRunner,
  NewOutboundReply,
  ReplyThreadState,
  ThreadMessageRecord,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { InMemoryMarketingEnquiries } from "../../testing/in-memory-marketing-enquiries.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import type { IRateLimitStore } from "../interfaces/rate-limit-store.js";
import { EnquiryReplyAddresses } from "./enquiry-reply-address.js";
import {
  ENQUIRY_REPLY_LIMITS,
  EnquiryReplyFailed,
  EnquiryReplyService,
  replyIdempotencyKey,
} from "./enquiry-reply.service.js";

const NOW = new Date("2026-12-12T11:00:00.000Z");
const MESSAGE_ID = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
const NEWER_ID = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a2";

const addresses = new EnquiryReplyAddresses({
  baseAddress: "replies@inbound.example.test",
  secret: "a-test-secret-of-at-least-thirty-two-characters",
});

const clientServices: EnquiryStaffViewer = {
  userId: "cs-1",
  readsGeneral: true,
  readsPrivateSale: true,
  canAssign: true,
  canReply: true,
};
/** A specialist reads private sale enquiries, and a general one only when it is theirs. */
const specialist: EnquiryStaffViewer = {
  userId: "spec-1",
  readsGeneral: false,
  readsPrivateSale: true,
  canAssign: true,
  canReply: true,
};
const readOnly: EnquiryStaffViewer = {
  userId: "ro-1",
  readsGeneral: true,
  readsPrivateSale: true,
  canAssign: false,
  canReply: false,
};
const sender = (userId: string) => ({ userId, signatureTeam: "Client services" });

type OutboxCall = {
  tx: unknown;
  input: {
    template: string;
    to: string;
    idempotencyKey?: string;
    category: string;
    stream?: string;
    vars: Record<string, unknown>;
  };
};

async function setup(
  options: {
    intent?: "general" | "lot" | "private_sale_sell";
    assignedToUserId?: string;
    thread?: Partial<ReplyThreadState>;
    limiter?: IRateLimitStore["increment"];
    addressesOverride?: Pick<EnquiryReplyAddresses, "addressFor" | "match">;
    /** Look-ups that find nothing, as when the other send has not committed yet. */
    blindLookups?: boolean;
  } = {},
) {
  const enquiries = new InMemoryMarketingEnquiries(() => NOW);
  const enquiry = await enquiries.createInTransaction(
    {},
    {
      intent: options.intent ?? "general",
      topic: "press",
      name: "Alex Morgan",
      email: "alex@example.com",
      message: "Is the frame original? Could I see it on Thursday?",
      marketingOptIn: false,
      ...(options.assignedToUserId ? { assignedToUserId: options.assignedToUserId } : {}),
    },
  );
  const outboxCalls: OutboxCall[] = [];
  const keys = new Map<string, string>();
  const retryOutcomes: Array<"requeued" | "in_flight" | "not_retryable"> = [];
  const retryCalls: Array<{ outboxId: string; expect: { template: string; to: string } }> = [];
  const outbox = {
    retryFailedInTransaction: vi.fn(
      async (_tx: unknown, outboxId: string, expect: { template: string; to: string }) => {
        retryCalls.push({ outboxId, expect });
        return retryOutcomes.shift() ?? "requeued";
      },
    ),
    enqueueInTransaction: vi.fn(async (tx: unknown, input: OutboxCall["input"]) => {
      outboxCalls.push({ tx, input });
      const key = input.idempotencyKey ?? "";
      const existing = keys.get(key);
      if (existing) return { outboxId: existing };
      const outboxId = `outbox-${keys.size + 1}`;
      keys.set(key, outboxId);
      return { outboxId };
    }),
  };
  const thread: ReplyThreadState = {
    newestMessageId: null,
    recent: [],
    latestClientMessage: null,
    acknowledgementProviderMessageId: "ack-uuid-1",
    ...options.thread,
  };
  /** Every message by id, of either direction, like the table's primary key. */
  const messages = new Map<string, ThreadMessageRecord>();
  const stored = new Map<string, ThreadMessageRecord & NewOutboundReply>();
  const drafts: Array<[string, string]> = [];
  const find = async (id: string) => (options.blindLookups ? null : (messages.get(id) ?? null));
  const replies: IEnquiryReplyRepository = {
    findMessageById: find,
    findMessageByIdInTransaction: async (_tx, id) => find(id),
    readThreadInTransaction: async () => thread,
    insertOutboundInTransaction: async (_tx, input) => {
      if (messages.has(input.id)) return false;
      const row = { ...input, direction: "outbound" as const };
      messages.set(input.id, row);
      stored.set(input.id, row);
      return true;
    },
    deleteDraftInTransaction: async (_tx, enquiryId, userId) => {
      drafts.push([enquiryId, userId]);
    },
  };
  const publish = vi.fn().mockResolvedValue(undefined);
  const events: IDomainEventSink = { publish, withTx: () => events };
  const transactionRunner = {
    runInTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({ tx: true }),
  } as unknown as ITransactionRunner;
  const increment = vi.fn(options.limiter ?? (async () => ({ allowed: true, remaining: 1 })));
  const decrement = vi.fn(async () => undefined);
  const log = { info: vi.fn() };
  const service = new EnquiryReplyService({
    enquiries,
    replies,
    users: { findById: async (id: string) => ({ id, name: "Sam Okafor" }) as never },
    outbox,
    addresses: options.addressesOverride ?? addresses,
    rateLimits: { increment, decrement },
    transactionRunner,
    events,
    webOrigin: "https://lax.example.test/",
    log,
  });
  return {
    service,
    enquiries,
    enquiry,
    outbox,
    outboxCalls,
    retryOutcomes,
    retryCalls,
    messages,
    stored,
    drafts,
    publish,
    increment,
    decrement,
    log,
  };
}

const input = (over: Record<string, unknown> = {}) => ({
  messageId: MESSAGE_ID,
  lastSeenMessageId: null as string | null,
  body: "Thank you for your patience.\nThe work is still available.",
  ...over,
});

describe("who may send a reply", () => {
  it("lets client services answer any enquiry they read", async () => {
    const t = await setup();
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toMatchObject({ ok: true, replayed: false, status: "waiting_on_client" });
  });

  it("lets the specialist it is assigned to answer a general enquiry they cannot otherwise read", async () => {
    const t = await setup({ assignedToUserId: "spec-1" });
    const result = await t.service.send(specialist, sender("spec-1"), t.enquiry.id, input());
    expect(result.ok).toBe(true);
  });

  it("does not let an unassigned specialist answer, and does not say the enquiry exists", async () => {
    const t = await setup();
    const result = await t.service.send(specialist, sender("spec-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_not_found" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.stored.size).toBe(0);
  });

  it("does not let a specialist answer an enquiry assigned to someone else", async () => {
    const t = await setup({ assignedToUserId: "other" });
    const result = await t.service.send(specialist, sender("spec-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_not_found" });
  });

  it("does not let read-only access answer an enquiry they can read", async () => {
    const t = await setup();
    const result = await t.service.send(readOnly, sender("ro-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "reply_forbidden" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
  });

  it("needs private sale read access for a private sale enquiry, as for opening it", async () => {
    const t = await setup({ intent: "private_sale_sell" });
    const noPrivate = { ...clientServices, readsPrivateSale: false };
    const result = await t.service.send(noPrivate, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_not_found" });
  });

  it("answers 'not found' for an enquiry that does not exist", async () => {
    const t = await setup();
    const result = await t.service.send(
      clientServices,
      sender("cs-1"),
      "00000000-0000-4000-8000-000000000999",
      input(),
    );
    expect(result).toEqual({ ok: false, error: "enquiry_not_found" });
  });
});

describe("what is queued", () => {
  it("sends to the address on the enquiry, as a transactional email on the bid template", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const [call] = t.outboxCalls;
    expect(call?.tx).toEqual({ tx: true });
    expect(call?.input).toMatchObject({
      template: "bid-enquiry-reply",
      to: "alex@example.com",
      category: "transactional",
      stream: "transactional",
    });
  });

  it("builds the variables on the server, with the thread's own Reply-To", async () => {
    const t = await setup({
      thread: {
        newestMessageId: "msg-9",
        recent: [
          {
            id: "msg-9",
            direction: "inbound",
            rfcMessageId: "<c9@mail.example.com>",
            providerMessageId: null,
          },
        ],
        latestClientMessage: { body: "Thursday at 2pm?", at: new Date("2026-12-12T09:14:00.000Z") },
      },
    });
    await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ lastSeenMessageId: "msg-9" }),
    );
    const vars = t.outboxCalls[0]?.input.vars;
    expect(vars).toEqual({
      reference: t.enquiry.reference,
      recipientName: "Alex Morgan",
      body: "Thank you for your patience.\nThe work is still available.",
      signatureName: "Sam",
      signatureTeam: "Client services",
      quotedText: "Thursday at 2pm?",
      quotedAt: "2026-12-12T09:14:00.000Z",
      privacyUrl: "https://lax.example.test/privacy",
      replyTo: addresses.addressFor(t.enquiry.id),
      inReplyTo: "<c9@mail.example.com>",
      references: ["<ack-uuid-1@mtasv.net>", "<c9@mail.example.com>"],
    });
    expect(addresses.match({ addresses: [String(vars?.replyTo)] })).toEqual({
      kind: "valid",
      enquiryId: t.enquiry.id,
    });
  });

  it("quotes the original enquiry when the client has not written since", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const vars = t.outboxCalls[0]?.input.vars;
    expect(vars?.quotedText).toBe("Is the frame original? Could I see it on Thursday?");
    expect(vars?.quotedAt).toBe(NOW.toISOString());
    expect(vars?.inReplyTo).toBe("<ack-uuid-1@mtasv.net>");
  });

  it("carries no address, header or recipient from the request", async () => {
    const t = await setup();
    await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({
        to: "attacker-to@evil.test",
        cc: "attacker-cc@evil.test",
        headers: [{ Name: "X", Value: "1" }],
      }) as never,
    );
    const { input: queued } = t.outboxCalls[0] ?? { input: undefined };
    expect(JSON.stringify(queued)).not.toContain("attacker-to@evil.test");
    expect(JSON.stringify(queued)).not.toContain("attacker-cc@evil.test");
    expect(queued?.vars).not.toHaveProperty("cc");
    expect(queued?.vars).not.toHaveProperty("headers");
  });

  it("stores the message on the thread with the fixed subject, linked to the email", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.stored.get(MESSAGE_ID)).toMatchObject({
      enquiryId: t.enquiry.id,
      sentByUserId: "cs-1",
      subject: `Re: Your enquiry (${t.enquiry.reference})`,
      body: "Thank you for your patience.\nThe work is still available.",
      outboxId: "outbox-1",
    });
  });

  it("deletes the sender's saved draft", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.drafts).toEqual([[t.enquiry.id, "cs-1"]]);
  });

  it("refuses to queue when the thread address does not name this thread", async () => {
    const t = await setup({
      addressesOverride: {
        addressFor: () => "replies+not-a-thread@inbound.example.test",
        match: () => ({ kind: "invalid" }),
      },
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "reply_address_unavailable" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.stored.size).toBe(0);
  });

  it("refuses to queue when the address names another thread", async () => {
    const t = await setup({
      addressesOverride: {
        addressFor: () => addresses.addressFor("00000000-0000-4000-8000-0000000000ff"),
        match: (i) => addresses.match(i),
      },
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "reply_address_unavailable" });
  });
});

describe("idempotency", () => {
  it("keys the email on the message id, and the key holds no address or text", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const key = t.outboxCalls[0]?.input.idempotencyKey;
    expect(key).toBe(replyIdempotencyKey(MESSAGE_ID));
    expect(key).toBe(`enquiry-reply:${MESSAGE_ID}`);
    expect(key).not.toContain("@");
    expect(key).not.toContain("alex");
    expect(key).not.toContain("example.com");
  });

  it("queues one email when the same send arrives twice", async () => {
    const t = await setup();
    const first = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const again = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(first).toMatchObject({ ok: true, replayed: false });
    expect(again).toMatchObject({
      ok: true,
      replayed: true,
      messageId: MESSAGE_ID,
      outboxId: "outbox-1",
    });
    expect(t.outbox.enqueueInTransaction).toHaveBeenCalledTimes(1);
    expect(t.stored.size).toBe(1);
  });

  it("answers a repeat from what was stored, after the thread has moved on and without using the allowance", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const used = t.increment.mock.calls.length;
    const again = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ lastSeenMessageId: NEWER_ID }),
    );
    expect(again).toMatchObject({ ok: true, replayed: true });
    expect(t.increment.mock.calls.length).toBe(used);
  });

  it("refuses the same id with different text, and queues nothing more", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const used = t.increment.mock.calls.length;
    const changed = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ body: "Something else entirely." }),
    );
    expect(changed).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.outbox.enqueueInTransaction).toHaveBeenCalledTimes(1);
    expect(t.stored.get(MESSAGE_ID)?.body).toBe(input().body);
    expect(t.increment.mock.calls.length).toBe(used);
  });

  it("refuses different text under the id inside the transaction too", async () => {
    const t = await setup({ blindLookups: false });
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const deps = (t.service as unknown as { deps: { replies: IEnquiryReplyRepository } }).deps;
    const locked = deps.replies.findMessageByIdInTransaction;
    deps.replies.findMessageById = async () => null;
    deps.replies.findMessageByIdInTransaction = locked;
    const changed = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ body: "Another text." }),
    );
    expect(changed).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.outbox.enqueueInTransaction).toHaveBeenCalledTimes(1);
  });

  it("answers the same id with the same text as a replay, whatever the last seen message", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const again = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ lastSeenMessageId: NEWER_ID }),
    );
    expect(again).toMatchObject({ ok: true, replayed: true, messageId: MESSAGE_ID });
  });

  it("does not let another person, or another enquiry, use a message id", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    const other = await t.service.send(
      { ...clientServices, userId: "cs-2" },
      sender("cs-2"),
      t.enquiry.id,
      input(),
    );
    expect(other).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.outbox.enqueueInTransaction).toHaveBeenCalledTimes(1);
  });
});

describe("a message id that is already taken", () => {
  const clientMessage = (enquiryId: string): ThreadMessageRecord => ({
    id: MESSAGE_ID,
    enquiryId,
    direction: "inbound",
    sentByUserId: null,
    outboxId: null,
    body: "A line the client wrote.",
  });

  it("is refused when it is the id of the client's message, and nothing is queued", async () => {
    const t = await setup();
    t.messages.set(MESSAGE_ID, clientMessage(t.enquiry.id));
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.stored.size).toBe(0);
    expect(t.publish).not.toHaveBeenCalled();
  });

  it("is refused for the id of a client's message on another enquiry too", async () => {
    const t = await setup();
    t.messages.set(MESSAGE_ID, clientMessage("another-enquiry"));
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
  });

  it("is refused inside the transaction as well, when the first look-up missed it", async () => {
    const t = await setup();
    const find = vi.fn();
    t.messages.set(MESSAGE_ID, clientMessage(t.enquiry.id));
    // The unlocked look-up cannot see it; the locked one must.
    const lookups = (t.service as unknown as { deps: { replies: IEnquiryReplyRepository } }).deps
      .replies;
    const locked = lookups.findMessageByIdInTransaction;
    lookups.findMessageById = async () => null;
    lookups.findMessageByIdInTransaction = async (...args) => {
      find();
      return locked(...args);
    };
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "message_id_in_use" });
    expect(find).toHaveBeenCalledTimes(1);
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
  });

  it("lets one of two sends of the same new id on two enquiries through, and refuses the other", async () => {
    // Neither send sees the other's row until it has written its own.
    const t = await setup({ blindLookups: true });
    const second = await t.enquiries.createInTransaction(
      {},
      {
        intent: "general",
        topic: "press",
        name: "Blake Rowe",
        email: "blake@example.com",
        message: "Is it still for sale?",
        marketingOptIn: false,
      },
    );
    const results = await Promise.all([
      t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input()),
      t.service.send(clientServices, sender("cs-1"), second.id, input()),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "message_id_in_use" }]);
    expect(t.stored.size).toBe(1);
    // The loser published nothing and kept no draft change or enquiry change.
    expect(
      t.publish.mock.calls.filter(([e]) => e.eventType === "marketing_enquiry.reply_sent"),
    ).toHaveLength(1);
  });
});

describe("a failure inside the send", () => {
  it("is thrown without the database's message, which would hold the reply text", async () => {
    const t = await setup();
    const body = "Private words for the client";
    const failure = Object.assign(
      new Error(`Failed query: insert into "marketing_enquiry_message" ... params: ${body}`),
      { cause: Object.assign(new Error(`duplicate key value ${body}`), { code: "23505" }) },
    );
    t.outbox.enqueueInTransaction.mockRejectedValueOnce(failure);
    const error = await t.service
      .send(clientServices, sender("cs-1"), t.enquiry.id, input({ body }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EnquiryReplyFailed);
    expect((error as EnquiryReplyFailed).pgCode).toBe("23505");
    expect((error as Error).message).not.toContain(body);
    expect((error as Error).cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain(body);
    expect((error as Error).stack ?? "").not.toContain(body);
  });
});

describe("trying a reply again", () => {
  /** A reply that was queued by `sender("cs-1")` and is now "Not sent". */
  async function failedReply(options: Parameters<typeof setup>[0] = {}) {
    const t = await setup(options);
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    t.publish.mockClear();
    t.increment.mockClear();
    t.decrement.mockClear();
    return t;
  }
  const retry = (t: Awaited<ReturnType<typeof setup>>, viewer = clientServices, user = "cs-1") =>
    t.service.retry(viewer, { userId: user }, t.enquiry.id, MESSAGE_ID);

  it("puts the failed email back in the queue, for the address on the enquiry", async () => {
    const t = await failedReply();
    const result = await retry(t);
    expect(result).toEqual({
      ok: true,
      messageId: MESSAGE_ID,
      outboxId: "outbox-1",
      status: "waiting_on_client",
      replayed: false,
    });
    expect(t.retryCalls).toEqual([
      { outboxId: "outbox-1", expect: { template: "bid-enquiry-reply", to: "alex@example.com" } },
    ]);
    // The same row: no new email is queued and no new message is written.
    expect(t.outbox.enqueueInTransaction).toHaveBeenCalledTimes(1);
    expect(t.stored.size).toBe(1);
  });

  it("may be done by anyone who may answer the enquiry, not only its sender", async () => {
    const t = await failedReply();
    const result = await retry(t, { ...clientServices, userId: "cs-2" }, "cs-2");
    expect(result).toMatchObject({ ok: true, replayed: false });
  });

  it("is audited with ids only, and changes nothing about the enquiry", async () => {
    const t = await failedReply();
    const before = await t.enquiries.findById(t.enquiry.id);
    await retry(t);
    expect(t.publish).toHaveBeenCalledTimes(1);
    expect(t.publish).toHaveBeenCalledWith({
      aggregateType: "marketing_enquiry",
      aggregateId: t.enquiry.id,
      eventType: "marketing_enquiry.reply_retried",
      payload: {
        enquiryId: t.enquiry.id,
        messageId: MESSAGE_ID,
        outboxId: "outbox-1",
        senderUserId: "cs-1",
      },
      actorUserId: "cs-1",
    });
    const text = JSON.stringify(t.publish.mock.calls);
    expect(text).not.toContain("alex@example.com");
    expect(text).not.toContain(input().body);
    expect(await t.enquiries.findById(t.enquiry.id)).toEqual(before);
  });

  it("uses the same limits as a send", async () => {
    const t = await failedReply();
    await retry(t);
    expect(t.increment.mock.calls).toEqual([
      ["rl:enquiry-reply:person:cs-1", 20, 600],
      [`rl:enquiry-reply:thread:${t.enquiry.id}`, 5, 600],
    ]);
    expect(t.decrement).not.toHaveBeenCalled();
  });

  it("refuses when a limit is used up, and puts nothing back in the queue", async () => {
    const t = await setup({
      limiter: async (key) =>
        key.includes(":thread:")
          ? { allowed: false, remaining: 0, retryAfterSec: 30 }
          : { allowed: true, remaining: 3 },
    });
    t.messages.set(MESSAGE_ID, {
      id: MESSAGE_ID,
      enquiryId: t.enquiry.id,
      direction: "outbound",
      sentByUserId: "cs-1",
      outboxId: "outbox-1",
      body: "x",
    });
    const result = await retry(t);
    expect(result).toEqual({ ok: false, error: "rate_limited", retryAfterSec: 30 });
    expect(t.retryCalls).toEqual([]);
  });

  it("sends nothing when the rate counter cannot be reached", async () => {
    const t = await setup({
      limiter: async () => {
        throw new Error("redis down");
      },
    });
    t.messages.set(MESSAGE_ID, {
      id: MESSAGE_ID,
      enquiryId: t.enquiry.id,
      direction: "outbound",
      sentByUserId: "cs-1",
      outboxId: "outbox-1",
      body: "x",
    });
    expect(await retry(t)).toEqual({ ok: false, error: "rate_limit_unavailable" });
    expect(t.retryCalls).toEqual([]);
  });

  it("answers a repeat of the retry as done already, without the allowance or a second audit event", async () => {
    const t = await failedReply();
    t.retryOutcomes.push("in_flight");
    const again = await retry(t);
    expect(again).toMatchObject({ ok: true, replayed: true, outboxId: "outbox-1" });
    expect(t.publish).not.toHaveBeenCalled();
    expect(t.decrement).toHaveBeenCalledTimes(2);
  });

  it("refuses an email that did not fail: sent, blocked or already purged", async () => {
    const t = await failedReply();
    t.retryOutcomes.push("not_retryable");
    expect(await retry(t)).toEqual({ ok: false, error: "reply_not_retryable" });
    expect(t.publish).not.toHaveBeenCalled();
    expect(t.decrement).toHaveBeenCalledTimes(2);
  });

  it("refuses a message that does not exist, is the client's, or is on another enquiry", async () => {
    const t = await failedReply();
    expect(
      await t.service.retry(clientServices, { userId: "cs-1" }, t.enquiry.id, NEWER_ID),
    ).toEqual({ ok: false, error: "reply_not_found" });
    t.messages.set(NEWER_ID, {
      id: NEWER_ID,
      enquiryId: t.enquiry.id,
      direction: "inbound",
      sentByUserId: null,
      outboxId: null,
      body: "Hello",
    });
    expect(
      await t.service.retry(clientServices, { userId: "cs-1" }, t.enquiry.id, NEWER_ID),
    ).toEqual({ ok: false, error: "reply_not_found" });
    t.messages.set(NEWER_ID, {
      id: NEWER_ID,
      enquiryId: "another-enquiry",
      direction: "outbound",
      sentByUserId: "cs-1",
      outboxId: "outbox-7",
      body: "Hello",
    });
    expect(
      await t.service.retry(clientServices, { userId: "cs-1" }, t.enquiry.id, NEWER_ID),
    ).toEqual({ ok: false, error: "reply_not_found" });
    expect(t.retryCalls).toEqual([]);
    // Looking for a message that is not there uses none of the allowance.
    expect(t.increment).not.toHaveBeenCalled();
  });

  it("refuses while the thread's reply address is not valid (SR17), and gives the allowance back", async () => {
    const t = await setup({
      addressesOverride: {
        addressFor: () => "x@inbound.example.test",
        match: () => ({ kind: "invalid" }) as never,
      },
    });
    t.messages.set(MESSAGE_ID, {
      id: MESSAGE_ID,
      enquiryId: t.enquiry.id,
      direction: "outbound",
      sentByUserId: "cs-1",
      outboxId: "outbox-1",
      body: "x",
    });
    expect(await retry(t)).toEqual({ ok: false, error: "reply_address_unavailable" });
    expect(t.retryCalls).toEqual([]);
    expect(t.decrement).toHaveBeenCalledTimes(2);
  });

  it("cannot be done by read-only access, and does not say whether the enquiry exists to others", async () => {
    const t = await failedReply();
    expect(await retry(t, readOnly, "ro-1")).toEqual({ ok: false, error: "reply_forbidden" });
    expect(await retry(t, specialist, "spec-1")).toEqual({
      ok: false,
      error: "enquiry_not_found",
    });
    expect(t.retryCalls).toEqual([]);
    expect(t.increment).not.toHaveBeenCalled();
  });

  it("cannot be done on a closed or an erased enquiry", async () => {
    const t = await failedReply();
    const real = t.enquiries.findById.bind(t.enquiries);
    vi.spyOn(t.enquiries, "findById").mockImplementation(async (id: string) => {
      const row = await real(id);
      return row ? { ...row, status: "closed" as const } : row;
    });
    expect(await retry(t)).toEqual({ ok: false, error: "enquiry_closed" });
    vi.spyOn(t.enquiries, "findById").mockImplementation(async (id: string) => {
      const row = await real(id);
      return row ? { ...row, email: ERASED_ENQUIRY.email } : row;
    });
    expect(await retry(t)).toEqual({ ok: false, error: "enquiry_erased" });
    expect(t.retryCalls).toEqual([]);
  });

  it("is refused when the enquiry was closed while it waited for the lock", async () => {
    const t = await failedReply();
    vi.spyOn(t.enquiries, "lockByIdInTransaction").mockResolvedValueOnce({
      ...t.enquiry,
      status: "closed" as const,
    });
    expect(await retry(t)).toEqual({ ok: false, error: "enquiry_closed" });
    expect(t.retryCalls).toEqual([]);
  });

  it("throws without the database's message when it fails, and gives the allowance back", async () => {
    const t = await failedReply();
    t.outbox.retryFailedInTransaction.mockRejectedValueOnce(
      Object.assign(new Error("Failed query: update ... params: secret words"), { code: "40P01" }),
    );
    const error = await retry(t).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EnquiryReplyFailed);
    expect((error as Error).message).not.toContain("secret words");
    expect(t.decrement).toHaveBeenCalledTimes(2);
  });
});

describe("the enquiry's state", () => {
  it("moves a new enquiry to waiting on the client, assigns it to the sender and says so", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.enquiry.status).toBe("waiting_on_client");
    expect(t.enquiry.assignedToUserId).toBe("cs-1");
    const types = t.publish.mock.calls.map(([event]) => event.eventType);
    expect(types).toEqual([
      "marketing_enquiry.status_changed",
      "marketing_enquiry.assigned",
      "marketing_enquiry.reply_sent",
    ]);
    expect(t.publish.mock.calls[1]?.[0].payload).toMatchObject({
      assignedToUserId: "cs-1",
      previousAssignedToUserId: null,
      source: "reply",
    });
  });

  it("keeps the assignee, and clears 'client replied'", async () => {
    const t = await setup({ assignedToUserId: "cs-9" });
    t.enquiry.status = "in_progress";
    t.enquiry.awaitingReplySince = new Date("2026-12-12T08:00:00.000Z");
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.enquiry.status).toBe("waiting_on_client");
    expect(t.enquiry.assignedToUserId).toBe("cs-9");
    expect(t.enquiry.awaitingReplySince).toBeNull();
    expect(t.publish.mock.calls.map(([e]) => e.eventType)).not.toContain(
      "marketing_enquiry.assigned",
    );
  });

  it("leaves a converted enquiry converted, and clears 'client replied'", async () => {
    const t = await setup({ assignedToUserId: "cs-9" });
    t.enquiry.status = "converted";
    t.enquiry.awaitingReplySince = NOW;
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toMatchObject({ ok: true, status: "converted" });
    expect(t.enquiry.awaitingReplySince).toBeNull();
    expect(t.publish.mock.calls.map(([e]) => e.eventType)).toEqual([
      "marketing_enquiry.reply_sent",
    ]);
  });

  it("does not touch the enquiry's version when nothing about it changes", async () => {
    const t = await setup({ assignedToUserId: "cs-9" });
    t.enquiry.status = "waiting_on_client";
    const version = t.enquiry.version;
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.enquiry.version).toBe(version);
  });

  it("cannot answer a closed enquiry", async () => {
    const t = await setup();
    t.enquiry.status = "closed";
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_closed" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.increment).not.toHaveBeenCalled();
  });

  it("cannot answer an erased enquiry", async () => {
    const t = await setup();
    t.enquiry.email = ERASED_ENQUIRY.email;
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_erased" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
  });

  it("refuses when someone wrote on the thread after the newest message the person saw", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    const result = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ lastSeenMessageId: "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a9" }),
    );
    expect(result).toEqual({ ok: false, error: "thread_changed", newestMessageId: NEWER_ID });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.stored.size).toBe(0);
    expect(t.enquiry.status).toBe("new");
  });

  it("refuses a thread that has a message when the person saw none", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toMatchObject({ ok: false, error: "thread_changed" });
  });

  it("sends once the person has seen the newest message ('send anyway')", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    const result = await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ lastSeenMessageId: NEWER_ID }),
    );
    expect(result.ok).toBe(true);
  });
});

describe("rate limits", () => {
  it("counts 20 per person and 5 per thread in ten minutes", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(ENQUIRY_REPLY_LIMITS).toEqual({ windowSec: 600, perPerson: 20, perThread: 5 });
    expect(t.increment.mock.calls).toEqual([
      ["rl:enquiry-reply:person:cs-1", 20, 600],
      [`rl:enquiry-reply:thread:${t.enquiry.id}`, 5, 600],
    ]);
  });

  it("refuses with the wait when a limit is used up, and queues nothing", async () => {
    const t = await setup({
      limiter: async (key) =>
        key.includes(":thread:")
          ? { allowed: false, remaining: 0, retryAfterSec: 240 }
          : { allowed: true, remaining: 3 },
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "rate_limited", retryAfterSec: 240 });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
    expect(t.stored.size).toBe(0);
  });

  it("sends nothing when the counter cannot be reached", async () => {
    const t = await setup({
      limiter: async () => {
        throw new Error("redis down");
      },
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "rate_limit_unavailable" });
    expect(t.outbox.enqueueInTransaction).not.toHaveBeenCalled();
  });

  const BOTH_KEYS = (enquiryId: string) => [
    ["rl:enquiry-reply:person:cs-1"],
    [`rl:enquiry-reply:thread:${enquiryId}`],
  ];

  it("keeps the allowance of a send that was queued", async () => {
    const t = await setup();
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.decrement).not.toHaveBeenCalled();
  });

  it("gives the allowance back when the thread changed, as nothing was sent", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toMatchObject({ ok: false, error: "thread_changed" });
    expect(t.decrement.mock.calls).toEqual(BOTH_KEYS(t.enquiry.id));
  });

  it("gives the allowance back when the thread's address is unavailable", async () => {
    const t = await setup({
      addressesOverride: {
        addressFor: () => "x@inbound.example.test",
        match: () => ({ kind: "invalid" }) as never,
      },
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "reply_address_unavailable" });
    expect(t.decrement.mock.calls).toEqual(BOTH_KEYS(t.enquiry.id));
  });

  it("gives the allowance back when the enquiry was closed while the send waited for its lock", async () => {
    const t = await setup();
    const closed = { ...t.enquiry, status: "closed" as const };
    vi.spyOn(t.enquiries, "lockByIdInTransaction").mockResolvedValueOnce(closed);
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "enquiry_closed" });
    expect(t.decrement.mock.calls).toEqual(BOTH_KEYS(t.enquiry.id));
  });

  it("gives the allowance back when the message id turns out to be taken", async () => {
    const t = await setup({ blindLookups: true });
    t.messages.set(MESSAGE_ID, {
      id: MESSAGE_ID,
      enquiryId: "another-enquiry",
      direction: "outbound",
      sentByUserId: "cs-1",
      outboxId: "outbox-9",
      body: "x",
    });
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toEqual({ ok: false, error: "message_id_in_use" });
    expect(t.decrement.mock.calls).toEqual(BOTH_KEYS(t.enquiry.id));
  });

  it("gives the allowance back when the send fails", async () => {
    const t = await setup();
    t.outbox.enqueueInTransaction.mockRejectedValueOnce(new Error("down"));
    await expect(
      t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input()),
    ).rejects.toThrow();
    expect(t.decrement.mock.calls).toEqual(BOTH_KEYS(t.enquiry.id));
  });

  it("gives back only the counts it took when the second limit refuses", async () => {
    const t = await setup({
      limiter: async (key) =>
        key.includes(":thread:")
          ? { allowed: false, remaining: 0, retryAfterSec: 60 }
          : { allowed: true, remaining: 3 },
    });
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.decrement.mock.calls).toEqual([["rl:enquiry-reply:person:cs-1"]]);
  });

  it("still works with a store that cannot give an allowance back", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    const deps = (t.service as unknown as { deps: { rateLimits: IRateLimitStore } }).deps;
    deps.rateLimits = { increment: t.increment };
    const result = await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(result).toMatchObject({ ok: false, error: "thread_changed" });
  });

  it("does not use the allowance for someone who may not answer", async () => {
    const t = await setup();
    await t.service.send(readOnly, sender("ro-1"), t.enquiry.id, input());
    expect(t.increment).not.toHaveBeenCalled();
  });
});

describe("audit and logs carry no personal data", () => {
  it("records ids and counts only", async () => {
    const t = await setup();
    await t.service.send(
      clientServices,
      sender("cs-1"),
      t.enquiry.id,
      input({ body: "😀".repeat(10) }),
    );
    const sent = t.publish.mock.calls
      .map(([e]) => e)
      .find((e) => e.eventType === "marketing_enquiry.reply_sent");
    expect(sent).toMatchObject({
      aggregateType: "marketing_enquiry",
      aggregateId: t.enquiry.id,
      actorUserId: "cs-1",
      payload: {
        enquiryId: t.enquiry.id,
        messageId: MESSAGE_ID,
        outboxId: "outbox-1",
        senderUserId: "cs-1",
        bodyLength: 10,
        statusBefore: "new",
        statusAfter: "waiting_on_client",
      },
    });
    const everything = JSON.stringify([t.publish.mock.calls, t.log.info.mock.calls]);
    for (const secret of ["alex@example.com", "Alex", "Thank you", "😀", "Sam", "Is the frame"]) {
      expect(everything).not.toContain(secret);
    }
  });

  it("publishes nothing when the send is refused", async () => {
    const t = await setup({ thread: { newestMessageId: NEWER_ID } });
    await t.service.send(clientServices, sender("cs-1"), t.enquiry.id, input());
    expect(t.publish).not.toHaveBeenCalled();
  });
});
