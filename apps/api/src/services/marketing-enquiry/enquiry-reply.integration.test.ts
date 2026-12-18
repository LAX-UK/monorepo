import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  domainEvent,
  emailEvent,
  emailOutbox,
  marketingEnquiry,
  marketingEnquiryMessage,
  marketingEnquiryReplyDraft,
} from "@auction/db/schema";
import { ERASED_ENQUIRY } from "@auction/domain";
import { PostmarkEmailService } from "@auction/email";
import { anonymiseEnquiries } from "@auction/persistence/lib";
import {
  DrizzleEmailWebhookIngestRepository,
  DrizzleEnquiryReplyRepository,
  DrizzleMarketingEnquiryRepository,
  DrizzleUserRepository,
} from "@auction/persistence/repositories";
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import { EnquiryReplyAddresses } from "./enquiry-reply-address.js";
import { EnquiryReplyService } from "./enquiry-reply.service.js";

const url = process.env.DATABASE_URL;

const staffId = "erep-int-staff";
const otherStaffId = "erep-int-other";
const enquiryId = "a0d00000-0000-4000-8000-0000000000f1";
const inboundId = "a0d00000-0000-4000-8000-0000000000f2";
const MESSAGE_ID = "a0d00000-0000-4000-8000-0000000000f3";
const SECOND_ID = "a0d00000-0000-4000-8000-0000000000f4";
const CLIENT_EMAIL = "erep-client@integration.test";
const t = new Date("2026-12-01T10:00:00Z");

const clientServices: EnquiryStaffViewer = {
  userId: staffId,
  readsGeneral: true,
  readsPrivateSale: true,
  canAssign: true,
  canReply: true,
};
const sender = { userId: staffId, signatureTeam: "Client services" };

const addresses = new EnquiryReplyAddresses({
  baseAddress: "replies@inbound.example.test",
  secret: "a-test-secret-of-at-least-thirty-two-characters",
});

class Rollback extends Error {}

/** Runs the body in one transaction that is always rolled back, so nothing is left behind. */
async function inRollback(
  run: (ctx: {
    tx: Database;
    service: EnquiryReplyService;
    events: ReturnType<typeof vi.fn>;
  }) => Promise<void>,
) {
  const db = createDb(url as string);
  try {
    await db
      .transaction(async (outer) => {
        const tx = outer as unknown as Database;
        await seedIdentityUserFixtures(
          tx,
          [staffId, otherStaffId].map((id) => ({
            id,
            name: id === staffId ? "Sam Okafor" : "Jo Other",
            email: `${id}@integration.test`,
            createdAt: t,
          })),
        );
        // The Bid API reads names from the identity directory, not from Identity's own table.
        await tx.insert(bidIdentityDirectory).values(
          [staffId, otherStaffId].map((id) => ({
            subjectId: id,
            email: `${id}@integration.test`,
            name: id === staffId ? "Sam Okafor" : "Jo Other",
            identityCreatedAt: t,
          })) as never,
        );
        await tx.insert(marketingEnquiry).values({
          id: enquiryId,
          intent: "general",
          topic: "press",
          name: "Alex Morgan",
          email: CLIENT_EMAIL,
          message: "Is the frame original? Could I see it on Thursday?",
          createdAt: t,
        } as never);
        // The acknowledgement, as it was sent: its provider id is what the reply references.
        await tx.insert(emailOutbox).values({
          idempotencyKey: `bid-enquiry-received:${enquiryId}`,
          toEmailHash: "ack-hash",
          template: "bid-enquiry-received",
          vars: {},
          status: "sent",
          category: "transactional",
          messageId: "ack-0000-uuid",
        } as never);
        await tx.insert(marketingEnquiryMessage).values({
          id: inboundId,
          enquiryId,
          direction: "inbound",
          providerMessageId: "inbound-provider-1",
          matchedBy: "token",
          fromEmailHash: "h",
          rfcMessageId: "<client-1@mail.example.com>",
          subject: "Re: Your enquiry",
          body: "Actually, could we make it Friday?",
          attachments: [],
          spfResult: "pass",
          dkimResult: "pass",
          createdAt: new Date("2026-12-01T11:00:00Z"),
        } as never);

        const events = vi.fn();
        const publisher = new DomainEventPublisher({
          publishValidateMode: "enforce",
          onPublishContractViolation: events,
        });
        const service = new EnquiryReplyService({
          enquiries: new DrizzleMarketingEnquiryRepository(tx),
          replies: new DrizzleEnquiryReplyRepository(tx),
          users: new DrizzleUserRepository(tx),
          outbox: new PostmarkEmailService(tx, { add: async () => undefined }),
          addresses,
          rateLimits: { increment: async () => ({ allowed: true, remaining: 5 }) },
          transactionRunner: {
            runInTransaction: (fn: (db: Database) => Promise<unknown>) => fn(tx),
          } as never,
          events: new DomainEventSink(publisher, tx),
          webOrigin: "https://lax.example.test",
          log: { info: () => undefined },
        });
        await run({ tx, service, events });
        throw new Rollback();
      })
      .catch((error) => {
        if (!(error instanceof Rollback)) throw error;
      });
  } finally {
    // The pool is closed by the process; the transaction above has already rolled back.
  }
}

describe.skipIf(!url)("staff replies to an enquiry (Postgres)", { timeout: 30_000 }, () => {
  it("stores the reply, queues the email with its headers, and moves the enquiry", async () => {
    await inRollback(async ({ tx, service, events }) => {
      await tx
        .insert(marketingEnquiryReplyDraft)
        .values({ enquiryId, userId: staffId, body: "draft" });
      const result = await service.send(clientServices, sender, enquiryId, {
        messageId: MESSAGE_ID,
        lastSeenMessageId: inboundId,
        body: "Friday works.\nSee you then.",
      });
      expect(result).toMatchObject({ ok: true, replayed: false, status: "waiting_on_client" });

      const [message] = await tx
        .select()
        .from(marketingEnquiryMessage)
        .where(eq(marketingEnquiryMessage.id, MESSAGE_ID));
      expect(message).toMatchObject({
        direction: "outbound",
        enquiryId,
        sentByUserId: staffId,
        subject: `Re: Your enquiry (${await referenceOf(tx)})`,
        body: "Friday works.\nSee you then.",
        rfcMessageId: null,
      });

      const [row] = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.id, message?.outboxId as string));
      expect(row).toMatchObject({
        template: "bid-enquiry-reply",
        category: "transactional",
        stream: "transactional",
        status: "pending",
        toSnapshot: CLIENT_EMAIL,
        idempotencyKey: `enquiry-reply:${MESSAGE_ID}`,
      });
      expect(row?.idempotencyKey).not.toContain("@");
      expect(row?.vars).toMatchObject({
        recipientName: "Alex Morgan",
        signatureName: "Sam",
        signatureTeam: "Client services",
        quotedText: "Actually, could we make it Friday?",
        replyTo: addresses.addressFor(enquiryId),
        inReplyTo: "<client-1@mail.example.com>",
        references: ["<ack-0000-uuid@mtasv.net>", "<client-1@mail.example.com>"],
      });

      const [enquiry] = await tx
        .select()
        .from(marketingEnquiry)
        .where(eq(marketingEnquiry.id, enquiryId));
      expect(enquiry).toMatchObject({ status: "waiting_on_client", assignedToUserId: staffId });

      const drafts = await tx
        .select()
        .from(marketingEnquiryReplyDraft)
        .where(eq(marketingEnquiryReplyDraft.enquiryId, enquiryId));
      expect(drafts).toEqual([]);

      const audit = await tx
        .select()
        .from(domainEvent)
        .where(eq(domainEvent.aggregateId, enquiryId));
      expect(audit.map((e) => e.eventType).sort()).toEqual([
        "marketing_enquiry.assigned",
        "marketing_enquiry.reply_sent",
        "marketing_enquiry.status_changed",
      ]);
      const sent = audit.find((e) => e.eventType === "marketing_enquiry.reply_sent");
      expect(sent?.payload).toEqual({
        enquiryId,
        messageId: MESSAGE_ID,
        outboxId: row?.id,
        senderUserId: staffId,
        bodyLength: 27,
        statusBefore: "new",
        statusAfter: "waiting_on_client",
      });
      expect(JSON.stringify(audit.map((e) => e.payload))).not.toContain(CLIENT_EMAIL);
      // The real publisher ran in enforce mode: nothing outside the allowlist was written.
      expect(events).not.toHaveBeenCalled();
    });
  });

  it("queues one email when the same send is made twice", async () => {
    await inRollback(async ({ tx, service }) => {
      const body = { messageId: MESSAGE_ID, lastSeenMessageId: inboundId, body: "Friday works." };
      const first = await service.send(clientServices, sender, enquiryId, body);
      const again = await service.send(clientServices, sender, enquiryId, body);
      expect(first).toMatchObject({ ok: true, replayed: false });
      expect(again).toMatchObject({
        ok: true,
        replayed: true,
        outboxId: first.ok ? first.outboxId : null,
      });
      const rows = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${MESSAGE_ID}`));
      expect(rows).toHaveLength(1);
      const messages = await tx
        .select()
        .from(marketingEnquiryMessage)
        .where(
          and(
            eq(marketingEnquiryMessage.enquiryId, enquiryId),
            eq(marketingEnquiryMessage.direction, "outbound"),
          ),
        );
      expect(messages).toHaveLength(1);
    });
  });

  it("refuses the same id with other text, and keeps the first reply as it was", async () => {
    await inRollback(async ({ tx, service }) => {
      const first = { messageId: MESSAGE_ID, lastSeenMessageId: inboundId, body: "Friday works." };
      expect(await service.send(clientServices, sender, enquiryId, first)).toMatchObject({
        ok: true,
        replayed: false,
      });
      const changed = await service.send(clientServices, sender, enquiryId, {
        ...first,
        body: "Actually, Saturday.",
      });
      expect(changed).toEqual({ ok: false, error: "message_id_in_use" });
      const [row] = await tx
        .select({ body: marketingEnquiryMessage.body })
        .from(marketingEnquiryMessage)
        .where(eq(marketingEnquiryMessage.id, MESSAGE_ID));
      expect(row?.body).toBe("Friday works.");
    });
  });

  it("sends a reply again once its email failed for good, from the same row", async () => {
    await inRollback(async ({ tx, service, events }) => {
      const first = { messageId: MESSAGE_ID, lastSeenMessageId: inboundId, body: "Friday works." };
      const sent = await service.send(clientServices, sender, enquiryId, first);
      const outboxId = sent.ok ? (sent.outboxId as string) : "";
      const row = () =>
        tx
          .select()
          .from(emailOutbox)
          .where(eq(emailOutbox.id, outboxId))
          .then((r) => r[0]);

      // Not failed yet: it is queued, so a retry is a repeat and changes nothing.
      expect(await service.retry(clientServices, sender, enquiryId, MESSAGE_ID)).toMatchObject({
        ok: true,
        replayed: true,
      });

      await tx
        .update(emailOutbox)
        .set({ status: "failed", attempts: 5, lastError: "boom", messageId: "pm-accepted" })
        .where(eq(emailOutbox.id, outboxId));
      // The provider already accepted it: a retry would send it twice, so it is refused.
      expect(await service.retry(clientServices, sender, enquiryId, MESSAGE_ID)).toMatchObject({
        ok: false,
        error: "reply_not_retryable",
      });
      expect((await row())?.status).toBe("failed");

      await tx.update(emailOutbox).set({ messageId: null }).where(eq(emailOutbox.id, outboxId));
      const before = await row();
      const retried = await service.retry(clientServices, sender, enquiryId, MESSAGE_ID);
      expect(retried).toMatchObject({ ok: true, replayed: false, outboxId });
      const after = await row();
      expect(after).toMatchObject({
        status: "pending",
        attempts: 0,
        lastError: null,
        messageId: null,
      });
      // The same content for the same person: nothing but the state was touched.
      expect({
        ...after,
        status: 0,
        attempts: 0,
        lastError: 0,
        messageId: 0,
        nextAttemptAt: 0,
      }).toEqual({
        ...before,
        status: 0,
        attempts: 0,
        lastError: 0,
        messageId: 0,
        nextAttemptAt: 0,
      });
      const [audit] = await tx
        .select()
        .from(domainEvent)
        .where(eq(domainEvent.eventType, "marketing_enquiry.reply_retried"));
      expect(audit?.payload).toEqual({
        enquiryId,
        messageId: MESSAGE_ID,
        outboxId,
        senderUserId: staffId,
      });
      expect(events).not.toHaveBeenCalled();

      // A second click while it is queued is the same answer, and no second audit event.
      expect(await service.retry(clientServices, sender, enquiryId, MESSAGE_ID)).toMatchObject({
        ok: true,
        replayed: true,
      });
      const audits = await tx
        .select()
        .from(domainEvent)
        .where(eq(domainEvent.eventType, "marketing_enquiry.reply_retried"));
      expect(audits).toHaveLength(1);

      // Once it went out, or when the client's own message is named, there is nothing to retry.
      await tx.update(emailOutbox).set({ status: "sent" }).where(eq(emailOutbox.id, outboxId));
      expect(await service.retry(clientServices, sender, enquiryId, MESSAGE_ID)).toEqual({
        ok: false,
        error: "reply_not_retryable",
      });
      expect(await service.retry(clientServices, sender, enquiryId, inboundId)).toEqual({
        ok: false,
        error: "reply_not_found",
      });
    });
  });

  it("refuses the id of the client's own message, and queues nothing", async () => {
    await inRollback(async ({ tx, service }) => {
      const result = await service.send(clientServices, sender, enquiryId, {
        messageId: inboundId,
        lastSeenMessageId: inboundId,
        body: "Friday works.",
      });
      expect(result).toEqual({ ok: false, error: "message_id_in_use" });
      const queued = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.template, "bid-enquiry-reply"));
      expect(queued).toEqual([]);
    });
  });

  it("writes a message id once: a second insert of the same id writes nothing and says so", async () => {
    await inRollback(async ({ tx }) => {
      const replies = new DrizzleEnquiryReplyRepository(tx);
      const reply = {
        enquiryId,
        sentByUserId: staffId,
        subject: "Re: Your enquiry",
        body: "Friday works.",
        outboxId: randomUUID(),
      };
      // The client's own message holds this id, so the insert must not fail with a key error.
      expect(await replies.insertOutboundInTransaction(tx, { ...reply, id: inboundId })).toBe(
        false,
      );
      expect(await replies.insertOutboundInTransaction(tx, { ...reply, id: MESSAGE_ID })).toBe(
        true,
      );
      expect(await replies.insertOutboundInTransaction(tx, { ...reply, id: MESSAGE_ID })).toBe(
        false,
      );
      expect(await replies.findMessageById(inboundId)).toMatchObject({ direction: "inbound" });
    });
  });

  it("refuses a send made without seeing the client's newest message", async () => {
    await inRollback(async ({ tx, service }) => {
      const result = await service.send(clientServices, sender, enquiryId, {
        messageId: MESSAGE_ID,
        lastSeenMessageId: null,
        body: "Friday works.",
      });
      expect(result).toEqual({ ok: false, error: "thread_changed", newestMessageId: inboundId });
      const rows = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.template, "bid-enquiry-reply"));
      expect(rows).toEqual([]);
    });
  });

  it("threads a second reply on the first one's own id as well", async () => {
    await inRollback(async ({ tx, service }) => {
      const first = await service.send(clientServices, sender, enquiryId, {
        messageId: MESSAGE_ID,
        lastSeenMessageId: inboundId,
        body: "First.",
      });
      expect(first.ok).toBe(true);
      // Once the first email is sent, the provider's id is on its outbox row.
      await tx
        .update(emailOutbox)
        .set({ status: "sent", messageId: "staff-0000-uuid" })
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${MESSAGE_ID}`));
      const second = await service.send(clientServices, sender, enquiryId, {
        messageId: SECOND_ID,
        lastSeenMessageId: MESSAGE_ID,
        body: "Second.",
      });
      expect(second.ok).toBe(true);
      const [row] = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${SECOND_ID}`));
      expect(row?.vars).toMatchObject({
        inReplyTo: "<client-1@mail.example.com>",
        references: [
          "<ack-0000-uuid@mtasv.net>",
          "<client-1@mail.example.com>",
          "<staff-0000-uuid@mtasv.net>",
        ],
      });
    });
  });

  it("erases the reply, its email's variables, address and delivery reports with the enquiry", async () => {
    await inRollback(async ({ tx, service }) => {
      const result = await service.send(clientServices, sender, enquiryId, {
        messageId: MESSAGE_ID,
        lastSeenMessageId: inboundId,
        body: "Friday works.",
      });
      expect(result.ok).toBe(true);
      // The email went out and the provider reported on it, quoting the recipient.
      await tx
        .update(emailOutbox)
        .set({ status: "sent", messageId: "staff-0000-uuid" })
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${MESSAGE_ID}`));
      await tx.insert(emailEvent).values([
        {
          messageId: "staff-0000-uuid",
          type: "delivered",
          payload: { Recipient: CLIENT_EMAIL, MessageID: "staff-0000-uuid" },
        },
        {
          messageId: "staff-0000-uuid",
          type: "bounce",
          payload: { Email: CLIENT_EMAIL, Details: `no mailbox ${CLIENT_EMAIL}` },
        },
      ]);

      await anonymiseEnquiries(tx, { kind: "email", email: CLIENT_EMAIL });

      const [message] = await tx
        .select()
        .from(marketingEnquiryMessage)
        .where(eq(marketingEnquiryMessage.id, MESSAGE_ID));
      expect(message).toMatchObject({ body: ERASED_ENQUIRY.note, subject: ERASED_ENQUIRY.note });
      const [row] = await tx
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${MESSAGE_ID}`));
      expect(row).toMatchObject({ vars: {}, toSnapshot: null });
      const events = await tx
        .select()
        .from(emailEvent)
        .where(eq(emailEvent.messageId, "staff-0000-uuid"));
      expect(events).toHaveLength(2);
      for (const event of events) expect(event.payload).toEqual({});
    });
  });

  it("empties a delivery report that arrives after the erasure", async () => {
    await inRollback(async ({ tx, service }) => {
      await service.send(clientServices, sender, enquiryId, {
        messageId: MESSAGE_ID,
        lastSeenMessageId: inboundId,
        body: "Friday works.",
      });
      await tx
        .update(emailOutbox)
        .set({ status: "sent", messageId: "staff-0000-uuid" })
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${MESSAGE_ID}`));
      await anonymiseEnquiries(tx, { kind: "email", email: CLIENT_EMAIL });

      const ingest = new DrizzleEmailWebhookIngestRepository(tx);
      await ingest.insertEmailEvent({
        messageId: "staff-0000-uuid",
        type: "delivered",
        provider: "postmark",
        payload: { Recipient: CLIENT_EMAIL },
      });
      const [late] = await tx
        .select()
        .from(emailEvent)
        .where(eq(emailEvent.messageId, "staff-0000-uuid"));
      expect(late?.payload).toEqual({});
    });
  });

  it("keeps the report of an email that is not a staff reply to an erased enquiry", async () => {
    await inRollback(async ({ tx }) => {
      const ingest = new DrizzleEmailWebhookIngestRepository(tx);
      await ingest.insertEmailEvent({
        messageId: "ack-0000-uuid",
        type: "delivered",
        provider: "postmark",
        payload: { Recipient: CLIENT_EMAIL },
      });
      const [event] = await tx
        .select()
        .from(emailEvent)
        .where(eq(emailEvent.messageId, "ack-0000-uuid"));
      expect(event?.payload).toEqual({ Recipient: CLIENT_EMAIL });
    });
  });
});

async function referenceOf(tx: Database): Promise<string> {
  const [row] = await tx
    .select({ reference: marketingEnquiry.reference })
    .from(marketingEnquiry)
    .where(eq(marketingEnquiry.id, enquiryId));
  return row?.reference as string;
}

const apiUrl = process.env.DATABASE_URL_API;

/**
 * The same send as the Bid API's own database role. Everything above runs as the owner, which
 * can do anything; this shows `api_app` holds each privilege the send needs (locking the enquiry,
 * writing the message, the outbox row and the events, deleting the draft). The rows are committed
 * for the role to see them, and removed after.
 */
describe.skipIf(!url || !apiUrl)("staff replies as the Bid API's role (Postgres)", () => {
  it("queues a reply and scrubs it again", { timeout: 30_000 }, async () => {
    const run = randomUUID().slice(0, 8);
    const staff = `erep-role-${run}`;
    const email = `erep-role-${run}@integration.test`;
    const owner = createDb(url as string);
    const api = createDb(apiUrl as string);
    await seedIdentityUserFixtures(owner, [
      { id: staff, name: "Sam Okafor", email: `${staff}@integration.test`, createdAt: t },
    ]);
    await owner.insert(bidIdentityDirectory).values({
      subjectId: staff,
      email: `${staff}@integration.test`,
      name: "Sam Okafor",
      identityCreatedAt: t,
    } as never);
    const [enquiry] = await owner
      .insert(marketingEnquiry)
      .values({
        intent: "general",
        topic: "press",
        name: "Alex Morgan",
        email,
        message: "Is the frame original?",
      } as never)
      .returning({ id: marketingEnquiry.id });
    const id = (enquiry as { id: string }).id;
    const messageId = randomUUID();
    await owner
      .insert(marketingEnquiryReplyDraft)
      .values({ enquiryId: id, userId: staff, body: "draft" });
    try {
      const service = new EnquiryReplyService({
        enquiries: new DrizzleMarketingEnquiryRepository(api),
        replies: new DrizzleEnquiryReplyRepository(api),
        users: new DrizzleUserRepository(api),
        outbox: new PostmarkEmailService(api, { add: async () => undefined }),
        addresses,
        rateLimits: { increment: async () => ({ allowed: true, remaining: 5 }) },
        transactionRunner: {
          runInTransaction: (fn: (db: Database) => Promise<unknown>) =>
            api.transaction((tx) => fn(tx as unknown as Database)),
        } as never,
        events: new DomainEventSink(
          new DomainEventPublisher({ publishValidateMode: "enforce" }),
          api,
        ),
        webOrigin: "https://lax.example.test",
        log: { info: () => undefined },
      });
      const viewer = { ...clientServices, userId: staff };
      const input = { messageId, lastSeenMessageId: null, body: "Friday works." };
      const result = await service.send(
        viewer,
        { userId: staff, signatureTeam: "Client services" },
        id,
        input,
      );
      expect(result).toMatchObject({ ok: true, replayed: false });
      expect(
        await service.send(viewer, { userId: staff, signatureTeam: "Client services" }, id, input),
      ).toMatchObject({ ok: true, replayed: true });

      const rows = await owner
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${messageId}`));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        toSnapshot: email,
        status: "pending",
        template: "bid-enquiry-reply",
      });
      expect(
        await owner
          .select()
          .from(marketingEnquiryReplyDraft)
          .where(eq(marketingEnquiryReplyDraft.enquiryId, id)),
      ).toEqual([]);

      await api.transaction((tx) =>
        anonymiseEnquiries(tx as unknown as Database, { kind: "email", email }),
      );
      const [after] = await owner
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${messageId}`));
      expect(after).toMatchObject({ vars: {}, toSnapshot: null, status: "suppressed" });
    } finally {
      await owner.delete(domainEvent).where(eq(domainEvent.aggregateId, id));
      await owner
        .delete(emailOutbox)
        .where(eq(emailOutbox.idempotencyKey, `enquiry-reply:${messageId}`));
      await owner.delete(marketingEnquiry).where(eq(marketingEnquiry.id, id));
      await owner.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, staff));
      await deleteIdentityUserFixtures(owner, [staff]);
    }
  });
});
