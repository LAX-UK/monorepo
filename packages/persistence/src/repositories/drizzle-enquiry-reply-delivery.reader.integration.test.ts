import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  emailEvent,
  emailOutbox,
  emailSuppression,
  marketingEnquiry,
  marketingEnquiryMessage,
} from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleEnquiryReplyDeliveryReader } from "./drizzle-enquiry-reply-delivery.reader.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;

/**
 * The delivery reader runs in the Bid API as `api_app`. It reads `email_outbox`, `email_event` and
 * `email_suppression` as well as the thread, so this runs it as that role (with `db:roles`
 * applied): a missing SELECT grant fails here rather than on the staff record. Rows are seeded and
 * removed as the owner.
 */
describe.skipIf(!OWNER_URL || !API_URL)(
  "enquiry reply delivery reader as api_app (integration)",
  { timeout: 30_000 },
  () => {
    it("reads each reply's email state, report kinds and suppression, newest 200 oldest first", async () => {
      const owner = createDb(OWNER_URL as string);
      const api = createDb(API_URL as string);
      const tag = randomUUID().slice(0, 8);
      const hash = (name: string) => `reader-it-${tag}-${name}`;
      const [enquiry] = await owner
        .insert(marketingEnquiry)
        .values({
          intent: "general",
          topic: "press",
          name: "Alex Morgan",
          email: `reader-it-${tag}@integration.test`,
          message: "Is the frame original?",
        } as never)
        .returning({ id: marketingEnquiry.id });
      const enquiryId = (enquiry as { id: string }).id;

      const base = Date.parse("2026-12-01T10:00:00Z");
      // Oldest first: the reader must give this order back, and cut the oldest when limited.
      const specs = [
        { key: "delivered", status: "sent", providerId: `pm-${tag}-1` },
        { key: "bounced", status: "sent", providerId: `pm-${tag}-2` },
        { key: "failed", status: "failed", providerId: null },
        { key: "failed-suppressed", status: "failed", providerId: null },
        { key: "failed-accepted", status: "failed", providerId: `pm-${tag}-5` },
      ] as const;
      const outboxIds: string[] = [];
      const messageIds: string[] = [];
      try {
        for (const [index, spec] of specs.entries()) {
          const [outbox] = await owner
            .insert(emailOutbox)
            .values({
              idempotencyKey: `reader-it:${tag}:${spec.key}`,
              toEmailHash: hash(spec.key),
              toSnapshot: spec.key === "failed" ? null : "someone@integration.test",
              template: "bid-enquiry-reply",
              vars: {},
              status: spec.status,
              category: "transactional",
              messageId: spec.providerId,
            } as never)
            .returning({ id: emailOutbox.id });
          const outboxId = (outbox as { id: string }).id;
          outboxIds.push(outboxId);
          const messageId = randomUUID();
          messageIds.push(messageId);
          await owner.insert(marketingEnquiryMessage).values({
            id: messageId,
            enquiryId,
            direction: "outbound",
            sentByUserId: null,
            subject: "Re: Your enquiry",
            body: "An answer.",
            attachments: [],
            outboxId,
            createdAt: new Date(base + index * 60_000),
          } as never);
        }
        const events = (outboxId: string | undefined, types: string[]) =>
          types.map((type) => ({
            outboxId: outboxId as string,
            messageId: `pm-${tag}`,
            type,
            payload: {},
          }));
        await owner.insert(emailEvent).values([
          // Repeated kinds: the reader reports each kind once.
          ...events(outboxIds[0], ["delivered", "open", "open", "open"]),
          ...events(outboxIds[1], ["delivered", "bounce"]),
        ] as never);
        // A report with no email: it belongs to no reply and must not appear.
        await owner
          .insert(emailEvent)
          .values({ outboxId: null, messageId: `pm-${tag}`, type: "bounce", payload: {} } as never);
        await owner
          .insert(emailSuppression)
          .values({ emailHash: hash("failed-suppressed"), reason: "hard_bounce" });

        const reader = new DrizzleEnquiryReplyDeliveryReader(api);
        const rows = await reader.listOutbound(enquiryId, 200);
        // The enquiry-level lookup, as api_app: by the hash of an address, with or without a reply.
        expect(await reader.suppressionReasonFor(hash("failed-suppressed"))).toBe("hard_bounce");
        expect(await reader.suppressionReasonFor(hash("delivered"))).toBeNull();

        expect(rows.map((r) => r.outboxId)).toEqual(outboxIds);
        expect(rows.map((r) => r.messageId)).toEqual(messageIds);
        expect(rows.every((r) => r.body === "An answer.")).toBe(true);
        expect(
          rows.map((r) => ({
            status: r.outboxStatus,
            provider: r.providerMessageId,
            retained: r.contentRetained,
            events: [...r.eventTypes].sort(),
            suppression: r.suppressionReason,
            template: r.template,
            hash: r.toEmailHash,
          })),
        ).toEqual([
          {
            status: "sent",
            provider: `pm-${tag}-1`,
            retained: true,
            events: ["delivered", "open"],
            suppression: null,
            template: "bid-enquiry-reply",
            hash: hash("delivered"),
          },
          {
            status: "sent",
            provider: `pm-${tag}-2`,
            retained: true,
            events: ["bounce", "delivered"],
            suppression: null,
            template: "bid-enquiry-reply",
            hash: hash("bounced"),
          },
          {
            status: "failed",
            provider: null,
            retained: false,
            events: [],
            suppression: null,
            template: "bid-enquiry-reply",
            hash: hash("failed"),
          },
          {
            status: "failed",
            provider: null,
            retained: true,
            events: [],
            suppression: "hard_bounce",
            template: "bid-enquiry-reply",
            hash: hash("failed-suppressed"),
          },
          {
            status: "failed",
            provider: `pm-${tag}-5`,
            retained: true,
            events: [],
            suppression: null,
            template: "bid-enquiry-reply",
            hash: hash("failed-accepted"),
          },
        ]);

        // Past the limit it is the newest that are kept, still oldest first.
        const newest = await reader.listOutbound(enquiryId, 2);
        expect(newest.map((r) => r.outboxId)).toEqual(outboxIds.slice(-2));
        // Another enquiry has none of them.
        expect(await reader.listOutbound(randomUUID(), 200)).toEqual([]);
      } finally {
        await owner.delete(emailSuppression).where(
          inArray(
            emailSuppression.emailHash,
            specs.map((s) => hash(s.key)),
          ),
        );
        await owner.delete(emailEvent).where(eq(emailEvent.messageId, `pm-${tag}`));
        await owner.delete(marketingEnquiry).where(eq(marketingEnquiry.id, enquiryId));
        await owner.delete(emailOutbox).where(inArray(emailOutbox.id, outboxIds));
      }
    });
  },
);
