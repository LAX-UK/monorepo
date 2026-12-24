import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { marketingEnquiry, marketingEnquiryReplyDraft, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleEnquiryReplyDraftRepository } from "./drizzle-enquiry-reply-draft.repository.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;

/**
 * The draft store runs in the Bid API as `api_app` (with `db:roles` applied): a lost grant on the
 * draft table or on the draft table fails here and not as a 500 while staff type.
 * Rows are seeded and removed as the owner.
 */
describe.skipIf(!OWNER_URL || !API_URL)(
  "enquiry reply drafts as api_app (integration)",
  { timeout: 30_000 },
  () => {
    it("saves, replaces, reads and deletes one draft per person, and lists others without text", async () => {
      const owner = createDb(OWNER_URL as string);
      const api = createDb(API_URL as string);
      const tag = randomUUID().slice(0, 8);
      const [sam, jo] = [`draft-it-sam-${tag}`, `draft-it-jo-${tag}`];
      await owner.insert(user).values([
        {
          id: sam,
          name: "Sam Fixture",
          email: `${sam}@integration.test`,
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: jo,
          name: "Jo Fixture",
          email: `${jo}@integration.test`,
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ] as never);
      const [enquiry] = await owner
        .insert(marketingEnquiry)
        .values({
          intent: "general",
          topic: "press",
          name: "Alex Morgan",
          email: `draft-it-${tag}@integration.test`,
          message: "Is the frame original?",
        } as never)
        .returning({ id: marketingEnquiry.id });
      const enquiryId = (enquiry as { id: string }).id;
      try {
        const drafts = new DrizzleEnquiryReplyDraftRepository(api);
        const t0 = new Date("2026-12-01T10:00:00Z");
        const t1 = new Date("2026-12-01T10:05:00Z");

        expect(await drafts.find(enquiryId, sam)).toBeNull();
        await drafts.save(enquiryId, sam, "First words", t0);
        const replaced = await drafts.save(enquiryId, sam, "Second words", t1);
        expect(replaced).toEqual({ body: "Second words", updatedAt: t1 });
        expect(await drafts.find(enquiryId, sam)).toEqual(replaced);
        await drafts.save(enquiryId, jo, "Jo's words", t0);

        const rows = await owner
          .select()
          .from(marketingEnquiryReplyDraft)
          .where(eq(marketingEnquiryReplyDraft.enquiryId, enquiryId));
        expect(rows).toHaveLength(2);

        const others = await drafts.listOthers(enquiryId, sam, new Date("2026-12-01T09:00:00Z"));
        expect(others).toEqual([{ userId: jo, updatedAt: t0 }]);
        expect(JSON.stringify(others)).not.toContain("words");
        // Older than the window: not "writing" any more.
        expect(await drafts.listOthers(enquiryId, sam, new Date("2026-12-01T10:01:00Z"))).toEqual(
          [],
        );

        await drafts.remove(enquiryId, sam);
        await drafts.remove(enquiryId, sam);
        expect(await drafts.find(enquiryId, sam)).toBeNull();
        expect(await drafts.find(enquiryId, jo)).not.toBeNull();
      } finally {
        await owner.delete(marketingEnquiry).where(eq(marketingEnquiry.id, enquiryId));
        await owner.delete(user).where(inArray(user.id, [sam, jo]));
      }
    });
  },
);
