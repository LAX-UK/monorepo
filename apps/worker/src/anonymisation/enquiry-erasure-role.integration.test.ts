import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  collectionBooking,
  collectionBookingLot,
  domainEvent,
  emailEvent,
  emailOutbox,
  enquiryInboundQuarantine,
  itemSubmission,
  marketingEnquiry,
  marketingEnquiryAttachment,
  marketingEnquiryMessage,
  marketingEnquiryNote,
  privateSaleDeal,
  privateSaleEnquiryDetail,
  uploadObject,
} from "@auction/db/schema";
import { ERASED_ENQUIRY } from "@auction/domain";
import { DrizzlePrivateSaleDealRepository } from "@auction/persistence/repositories";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonymiseBidPersonalData } from "./anonymise-bid-personal-data.js";
import { BID_ANONYMISATION_RULES } from "./bid-personal-data-policy.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

class RolledBack extends Error {}

/** Everything the enquiry erasure reads to decide whether an enquiry is held, besides the enquiry. */
const READ_TABLES = [
  "private_sale_deal",
  "private_sale_deal_party",
  "private_sale_deal_party_history",
  "private_sale_deal_stage_history",
  "kyc_watchlist_screening",
  "kyc_verification",
  "source_of_funds",
  "bid_user_profile",
  "domain_events",
];

/**
 * Erasing a person who sent an enquiry, run as `worker_app` against real rows. The probe in
 * bid-anonymisation-role-contract finds no rows for a made-up person and stops after its first
 * read, so it cannot show a missing UPDATE or DELETE. This seeds an enquiry with a note, private
 * sale details and an attached file, runs the rule in a transaction, checks what it did, and rolls
 * the transaction back.
 */
describe.skipIf(!ownerUrl || !workerUrl)("enquiry erasure as worker_app (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const subject = `enq-erase-subject-${run}`;
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(ownerUrl!);
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const worker = createDb(workerUrl!);
  const rule = BID_ANONYMISATION_RULES.find((r) => r.table === "marketing_enquiry");
  let enquiryId = "";
  let uploadId = "";
  const entityId = randomUUID();
  const venueId = randomUUID();
  let bookingId = "";

  beforeAll(async () => {
    const now = new Date();
    await owner.execute(sql`
      insert into "user" (id, name, email, email_verified, created_at, updated_at)
      values (${subject}, 'Subject', ${`${subject}@integration.test`}, true, ${now}, ${now})`);
    const [enquiry] = await owner
      .insert(marketingEnquiry)
      .values({
        intent: "private_sale_sell",
        topic: "selling",
        name: "Maya Okafor",
        email: `${subject}@integration.test`,
        phone: "+447700900123",
        message: "I would like to sell a painting.",
        userId: subject,
      })
      .returning({ id: marketingEnquiry.id });
    enquiryId = (enquiry as { id: string }).id;
    await owner
      .insert(marketingEnquiryNote)
      .values({ enquiryId, body: "Called Maya on her mobile" });
    await owner.insert(privateSaleEnquiryDetail).values({
      enquiryId,
      locationTown: "Bath",
      locationCountry: "GB",
      lookingFor: "A valuation",
    });
    const [upload] = await owner
      .insert(uploadObject)
      .values({
        ownerUserId: subject,
        kind: "enquiry_image",
        key: `enquiry/${run}/photo.jpg`,
        declaredContentType: "image/jpeg",
        declaredByteSize: 1000,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      })
      .returning({ id: uploadObject.id });
    uploadId = (upload as { id: string }).id;
    await owner
      .insert(marketingEnquiryAttachment)
      .values({ enquiryId, uploadObjectId: uploadId, kind: "image", position: 0 });

    // A live collection visit on the person's own account, with a lot held for it.
    await owner.execute(sql`
      insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      values (${entityId}, 'Subject personal', 'individual', 'private_collector', ${subject}, 'approved')`);
    await owner.execute(sql`
      insert into venue (id, legal_entity_id, name, address_line1, city, postcode, country)
      values (${venueId}, ${entityId}, 'Probe gallery', '1 Test Street', 'London', 'W1W 6YW', 'GB')`);
    const lot = await owner.execute<{ id: string }>(sql`
      insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status)
      values (gen_random_uuid(), ${entityId}::uuid, 'Probe lot', 'english', 100, 100,
         now() - interval '30 days', now() - interval '20 days', 'ended')
      returning id`);
    const [booking] = await owner
      .insert(collectionBooking)
      .values({
        legalEntityId: entityId,
        venueId,
        slotStart: new Date(Date.UTC(2032, 5, 1, 10, 0)),
        slotEnd: new Date(Date.UTC(2032, 5, 1, 10, 30)),
        seat: 1,
        status: "booked",
        bookedByUserId: subject,
        collectorKind: "self",
        collectorName: "Maya Okafor",
        idempotencyKey: randomUUID(),
        requestFingerprint: randomUUID(),
      } as typeof collectionBooking.$inferInsert)
      .returning({ id: collectionBooking.id });
    bookingId = (booking as { id: string }).id;
    await owner
      .insert(collectionBookingLot)
      .values({ bookingId, lotId: (lot.rows[0] as { id: string }).id, active: true });
  });

  afterAll(async () => {
    await owner.execute(
      sql`delete from domain_events where aggregate_type = 'collection_booking' and aggregate_id = ${bookingId}`,
    );
    await owner.execute(
      sql`delete from collection_booking_lot where booking_id = ${bookingId}::uuid`,
    );
    await owner.execute(sql`delete from collection_booking where venue_id = ${venueId}`);
    await owner.execute(sql`delete from lot where seller_legal_entity_id = ${entityId}`);
    await owner.execute(sql`delete from venue where id = ${venueId}`);
    await owner.execute(sql`delete from legal_entity where id = ${entityId}`);
    await owner.delete(marketingEnquiry).where(eq(marketingEnquiry.id, enquiryId));
    await owner.delete(uploadObject).where(eq(uploadObject.id, uploadId));
    await owner.execute(sql`delete from "user" where id = ${subject}`);
  });

  it("replaces the sender's details, the note and the private sale details, and detaches the file", async () => {
    if (!rule) throw new Error("No marketing_enquiry rule in the policy");
    let counts: unknown;
    let seen: Record<string, unknown> = {};
    try {
      await worker.transaction(async (tx) => {
        counts = await rule.apply(tx as never, {
          subjectIds: [subject],
          personalLegalEntityIds: [],
          pseudonym: "Deleted user 7F3A",
        });
        const [row] = await tx
          .select()
          .from(marketingEnquiry)
          .where(eq(marketingEnquiry.id, enquiryId));
        const [note] = await tx
          .select()
          .from(marketingEnquiryNote)
          .where(eq(marketingEnquiryNote.enquiryId, enquiryId));
        const [detail] = await tx
          .select()
          .from(privateSaleEnquiryDetail)
          .where(eq(privateSaleEnquiryDetail.enquiryId, enquiryId));
        const attachments = await tx
          .select()
          .from(marketingEnquiryAttachment)
          .where(eq(marketingEnquiryAttachment.enquiryId, enquiryId));
        const [file] = await tx.select().from(uploadObject).where(eq(uploadObject.id, uploadId));
        seen = { row, note, detail, attachments, file };
        throw new RolledBack();
      });
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
    }

    expect(counts).toMatchObject({
      marketing_enquiry: 1,
      marketing_enquiry_note: 1,
      marketing_enquiry_attachment: 1,
    });
    expect(seen.row).toMatchObject({
      name: ERASED_ENQUIRY.name,
      email: ERASED_ENQUIRY.email,
      phone: null,
      message: ERASED_ENQUIRY.message,
      version: 2,
    });
    expect(seen.note).toMatchObject({ body: ERASED_ENQUIRY.note });
    expect(seen.detail).toMatchObject({
      locationTown: null,
      locationCountry: null,
      lookingFor: null,
    });
    expect(seen.attachments).toEqual([]);
    expect((seen.file as { expiresAt: Date }).expiresAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("scrubs a staff reply, its email and the provider's reports of it, as worker_app", async () => {
    if (!rule) throw new Error("No marketing_enquiry rule in the policy");
    const providerId = `enq-erase-reply-${run}`;
    const [outbox] = await owner
      .insert(emailOutbox)
      .values({
        idempotencyKey: `enquiry-reply:${randomUUID()}`,
        toEmailHash: "h",
        toSnapshot: `${subject}@integration.test`,
        template: "bid-enquiry-reply",
        vars: { body: "Thursday at 2pm, Maya", recipientName: "Maya" },
        status: "sent",
        category: "transactional",
        messageId: providerId,
      })
      .returning({ id: emailOutbox.id });
    const outboxId = (outbox as { id: string }).id;
    await owner.insert(marketingEnquiryMessage).values({
      enquiryId,
      direction: "outbound",
      subject: "Re: Your enquiry (E-1)",
      body: "Thursday at 2pm, Maya",
      outboxId,
    });
    await owner.insert(emailEvent).values({
      messageId: providerId,
      type: "delivered",
      payload: { Recipient: `${subject}@integration.test` },
    });
    let seen: { vars: unknown; payloads: unknown[] } = { vars: null, payloads: [] };
    try {
      await worker.transaction(async (tx) => {
        await rule.apply(tx as never, {
          subjectIds: [subject],
          personalLegalEntityIds: [],
          pseudonym: "Deleted user 7F3A",
        });
        const [row] = await tx.select().from(emailOutbox).where(eq(emailOutbox.id, outboxId));
        const events = await tx
          .select()
          .from(emailEvent)
          .where(eq(emailEvent.messageId, providerId));
        seen = { vars: row?.vars, payloads: events.map((event) => event.payload) };
        throw new RolledBack();
      });
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
    } finally {
      await owner.delete(emailEvent).where(eq(emailEvent.messageId, providerId));
      await owner
        .delete(marketingEnquiryMessage)
        .where(eq(marketingEnquiryMessage.outboxId, outboxId));
      await owner.delete(emailOutbox).where(eq(emailOutbox.id, outboxId));
    }
    expect(seen).toEqual({ vars: {}, payloads: [{}] });
  });

  it("replaces the staff review reason in the held-mail events for the erased enquiry, as worker_app", async () => {
    if (!rule) throw new Error("No marketing_enquiry rule in the policy");
    const [held] = await owner
      .insert(enquiryInboundQuarantine)
      .values({
        providerMessageId: `enq-erase-held-${run}`,
        reason: "sender_mismatch",
        fromAddress: "someone@integration.test",
        subject: "Re: your enquiry",
        body: "Held text",
        attachments: [],
        spfResult: "pass",
        dkimResult: "none",
        suspectedEnquiryId: enquiryId,
      } as never)
      .returning({ id: enquiryInboundQuarantine.id });
    const heldId = (held as { id: string }).id;
    const otherAggregate = randomUUID();
    const seeded = await owner
      .insert(domainEvent)
      .values([
        {
          aggregateType: "marketing_enquiry",
          aggregateId: enquiryId,
          eventType: "marketing_enquiry.inbound_attached",
          payload: { enquiryId, quarantineId: randomUUID(), reviewReason: "Maya's PA, by phone" },
          producer: "integration_test",
        },
        {
          aggregateType: "enquiry_inbound_quarantine",
          aggregateId: heldId,
          eventType: "marketing_enquiry.inbound_discarded",
          payload: { quarantineId: heldId, reason: "sender_mismatch", reviewReason: "Maya's spam" },
          producer: "integration_test",
        },
        {
          aggregateType: "enquiry_inbound_quarantine",
          aggregateId: otherAggregate,
          eventType: "marketing_enquiry.inbound_discarded",
          payload: { quarantineId: otherAggregate, reason: "unmatched", reviewReason: "Other" },
          producer: "integration_test",
        },
      ])
      .returning({ id: domainEvent.id });
    const ids = seeded.map((row) => row.id);
    let payloads: unknown[] = [];
    try {
      try {
        await worker.transaction(async (tx) => {
          await rule.apply(tx as never, {
            subjectIds: [subject],
            personalLegalEntityIds: [],
            pseudonym: "Deleted user 7F3A",
          });
          const rows = await tx
            .select({ id: domainEvent.id, payload: domainEvent.payload })
            .from(domainEvent)
            .where(inArray(domainEvent.id, ids));
          payloads = ids.map((id) => rows.find((row) => row.id === id)?.payload);
          throw new RolledBack();
        });
      } catch (error) {
        if (!(error instanceof RolledBack)) throw error;
      }
    } finally {
      await owner.delete(domainEvent).where(inArray(domainEvent.id, ids));
      await owner.delete(enquiryInboundQuarantine).where(eq(enquiryInboundQuarantine.id, heldId));
    }
    const [attached, discarded, other] = payloads as Array<Record<string, unknown>>;
    // Only the reason is replaced; ids and codes stay. Someone else's event is untouched.
    expect(attached).toMatchObject({ enquiryId, reviewReason: ERASED_ENQUIRY.note });
    expect(discarded).toEqual({
      quarantineId: heldId,
      reason: "sender_mismatch",
      reviewReason: ERASED_ENQUIRY.note,
    });
    expect(other).toMatchObject({ reviewReason: "Other" });
  });

  it("runs the whole policy for a person with a live visit and an enquiry, as worker_app", async () => {
    let counts: Record<string, number> = {};
    let seen: Record<string, unknown> = {};
    try {
      await worker.transaction(async (tx) => {
        counts = await anonymiseBidPersonalData(tx as never, subject);
        const [row] = await tx
          .select()
          .from(marketingEnquiry)
          .where(eq(marketingEnquiry.id, enquiryId));
        const [visit] = await tx
          .select()
          .from(collectionBooking)
          .where(eq(collectionBooking.id, bookingId));
        const [hold] = await tx
          .select()
          .from(collectionBookingLot)
          .where(eq(collectionBookingLot.bookingId, bookingId));
        const events = await tx
          .select({ eventType: domainEvent.eventType })
          .from(domainEvent)
          .where(eq(domainEvent.aggregateId, bookingId));
        seen = { row, visit, hold, events };
        throw new RolledBack();
      });
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
    }
    expect(counts).toMatchObject({
      marketing_enquiry: 1,
      collection_booking_cancelled: 1,
      collection_booking: 1,
    });
    expect(seen.row).toMatchObject({ name: ERASED_ENQUIRY.name });
    expect(seen.visit).toMatchObject({ status: "cancelled", collectorEmail: null });
    expect(seen.hold).toMatchObject({ active: false });
    expect(seen.events).toContainEqual({ eventType: "collection.booking.cancelled" });
  });

  it("leaves the rows as they were once the transaction is rolled back", async () => {
    const [row] = await owner
      .select()
      .from(marketingEnquiry)
      .where(eq(marketingEnquiry.id, enquiryId));
    expect(row).toMatchObject({ name: "Maya Okafor", version: 1 });
  });

  it.each(READ_TABLES)("may read %s, which the held-enquiry check uses", async (table) => {
    let error: unknown = null;
    try {
      await worker.transaction(async (tx) => {
        try {
          await tx.execute(sql`select 1 from ${sql.identifier(table)} limit 0`);
        } catch (e) {
          error = e;
        }
        throw new RolledBack();
      });
    } catch (e) {
      if (!(e instanceof RolledBack)) throw e;
    }
    expect(error).toBeNull();
  });
});

/**
 * A converted private sale enquiry belongs to its deal and is held, not erased, while the deal's
 * record must be kept (data requests: held enquiries; private sales: record retention). The deal
 * history is append-only, so nothing here is committed: the owner seeds inside one transaction,
 * switches to `worker_app` for the rule and the reads, and the transaction is rolled back.
 */
describe.skipIf(!ownerUrl || !workerUrl)("held enquiry erasure as worker_app (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const subject = `enq-held-subject-${run}`;
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(ownerUrl!);
  const rule = BID_ANONYMISATION_RULES.find((r) => r.table === "marketing_enquiry");

  it("keeps an enquiry whose cancelled deal was agreed, and erases one whose deal never was", async () => {
    if (!rule) throw new Error("No marketing_enquiry rule in the policy");
    const cancelledAt = new Date(Date.now() - 30 * 86_400_000);
    const now = new Date();
    let counts: unknown;
    let seen: Record<string, unknown> = {};
    try {
      await owner.transaction(async (tx) => {
        const entityId = randomUUID();
        await tx.execute(sql`
          insert into "user" (id, name, email, email_verified, created_at, updated_at)
          values (${subject}, 'Subject', ${`${subject}@integration.test`}, true, ${now}, ${now})`);
        await tx.execute(sql`
          insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
          values (${entityId}, 'Held subject personal', 'individual', 'private_collector', ${subject}, 'approved')`);
        const [submission] = await tx
          .insert(itemSubmission)
          .values({
            legalEntityId: entityId,
            title: "Held probe work",
            status: "draft",
            submittedByUserId: subject,
          })
          .returning({ id: itemSubmission.id });

        const seedConverted = async (message: string, agreed: boolean) => {
          const [enquiry] = await tx
            .insert(marketingEnquiry)
            .values({
              intent: "private_sale_sell",
              topic: "selling",
              name: "Maya Okafor",
              email: `${subject}@integration.test`,
              phone: "+447700900123",
              message,
              status: "converted",
              userId: subject,
            })
            .returning({ id: marketingEnquiry.id });
          const enquiryId = (enquiry as { id: string }).id;
          await tx
            .insert(marketingEnquiryNote)
            .values({ enquiryId, body: "Called Maya on her mobile" });
          await tx.insert(privateSaleEnquiryDetail).values({
            enquiryId,
            locationTown: "Bath",
            locationCountry: "GB",
            lookingFor: "A valuation",
          });
          const deal = await new DrizzlePrivateSaleDealRepository(tx as never).create({
            itemSubmissionId: (submission as { id: string }).id,
            sourceEnquiryId: enquiryId,
            ownerUserId: subject,
            seller: { legalEntityId: entityId, actingUserId: subject },
            buyerFeeBps: 0,
            sellerCommissionBps: null,
            actorUserId: subject,
          });
          // Cancelled; one had reached agreement on a price, the other had not.
          await tx
            .update(privateSaleDeal)
            .set({
              stage: "cancelled",
              cancelReason: "Seller withdrew",
              cancelledAt,
              ...(agreed ? { agreedAt: cancelledAt, priceMinor: 100, agreedByUserId: null } : {}),
            })
            .where(eq(privateSaleDeal.id, deal.id));
          return enquiryId;
        };
        const heldId = await seedConverted("Held: a painting to sell", true);
        const releasedId = await seedConverted("Released: another painting", false);

        await tx.execute(sql`set local role worker_app`);
        counts = await rule.apply(tx as never, {
          subjectIds: [subject],
          personalLegalEntityIds: [],
          pseudonym: "Deleted user 7F3A",
        });
        const read = async (id: string) => {
          const [row] = await tx.select().from(marketingEnquiry).where(eq(marketingEnquiry.id, id));
          const [note] = await tx
            .select()
            .from(marketingEnquiryNote)
            .where(eq(marketingEnquiryNote.enquiryId, id));
          const [detail] = await tx
            .select()
            .from(privateSaleEnquiryDetail)
            .where(eq(privateSaleEnquiryDetail.enquiryId, id));
          return { row, note, detail };
        };
        seen = { held: await read(heldId), released: await read(releasedId) };
        throw new RolledBack();
      });
    } catch (error) {
      if (!(error instanceof RolledBack)) throw error;
    }

    // One erased (with its note), one held and reported as held, and nothing detached.
    expect(counts).toEqual({
      marketing_enquiry: 1,
      marketing_enquiry_note: 1,
      marketing_enquiry_attachment: 0,
      marketing_enquiry_held: 1,
      marketing_enquiry_reply_draft: 0,
      marketing_enquiry_message_outbound: 0,
    });
    const { held, released } = seen as Record<
      "held" | "released",
      { row: unknown; note: unknown; detail: unknown }
    >;
    expect(held.row).toMatchObject({
      name: "Maya Okafor",
      email: `${subject}@integration.test`,
      phone: "+447700900123",
      message: "Held: a painting to sell",
      version: 1,
    });
    expect(held.note).toMatchObject({ body: "Called Maya on her mobile" });
    expect(held.detail).toMatchObject({
      locationTown: "Bath",
      locationCountry: "GB",
      lookingFor: "A valuation",
    });
    expect(released.row).toMatchObject({
      name: ERASED_ENQUIRY.name,
      email: ERASED_ENQUIRY.email,
      phone: null,
      message: ERASED_ENQUIRY.message,
      version: 2,
    });
    expect(released.note).toMatchObject({ body: ERASED_ENQUIRY.note });
    expect(released.detail).toMatchObject({
      locationTown: null,
      locationCountry: null,
      lookingFor: null,
    });
  });
});
