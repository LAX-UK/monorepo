import { ERASED_ENQUIRY } from "@auction/domain";
import type {
  IEnquiryReplyDraftRepository,
  ReplyDraftPresence,
  ReplyDraftRecord,
} from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { InMemoryMarketingEnquiries } from "../../testing/in-memory-marketing-enquiries.js";
import type { EnquiryStaffViewer } from "../interfaces/marketing-enquiry-service.js";
import type { IRateLimitStore } from "../interfaces/rate-limit-store.js";
import {
  EnquiryReplyDraftService,
  REPLY_DRAFT_PRESENCE_MINUTES,
  REPLY_DRAFT_SAVES_PER_MINUTE,
} from "./enquiry-reply-draft.service.js";

const NOW = new Date("2026-12-12T11:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const staff: EnquiryStaffViewer = {
  userId: "jo-1",
  readsGeneral: true,
  readsPrivateSale: true,
  canAssign: true,
  canReply: true,
};

/** Drafts kept in memory, as the table keeps them: one per person per enquiry. */
class InMemoryDrafts implements IEnquiryReplyDraftRepository {
  readonly rows = new Map<string, ReplyDraftRecord>();
  private key = (enquiryId: string, userId: string) => `${enquiryId}:${userId}`;

  async find(enquiryId: string, userId: string) {
    const row = this.rows.get(this.key(enquiryId, userId));
    return row ? { body: row.body, updatedAt: row.updatedAt } : null;
  }
  async save(enquiryId: string, userId: string, body: string, at: Date) {
    const row = { body, updatedAt: at };
    this.rows.set(this.key(enquiryId, userId), row);
    return { body, updatedAt: at };
  }
  async remove(enquiryId: string, userId: string) {
    this.rows.delete(this.key(enquiryId, userId));
  }
  async listOthers(enquiryId: string, exceptUserId: string, since: Date) {
    const found: ReplyDraftPresence[] = [];
    for (const [key, row] of this.rows) {
      const [id, userId] = key.split(":") as [string, string];
      if (id === enquiryId && userId !== exceptUserId && row.updatedAt >= since) {
        found.push({ userId, updatedAt: row.updatedAt });
      }
    }
    return found.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }
}

async function setup(rateLimits?: IRateLimitStore) {
  const enquiries = new InMemoryMarketingEnquiries(() => NOW);
  const enquiry = await enquiries.createInTransaction(
    {},
    {
      intent: "general",
      topic: "press",
      name: "Ada Lovelace",
      email: "ada@example.com",
      message: "A message that is long enough.",
      marketingOptIn: false,
    },
  );
  const drafts = new InMemoryDrafts();
  const names = new Map<string, string | null>();
  const users = { findById: async (id: string) => ({ name: names.get(id) ?? null }) as never };
  const service = new EnquiryReplyDraftService({
    enquiries,
    drafts,
    users,
    now: () => NOW,
    ...(rateLimits ? { rateLimits } : {}),
  });
  return { service, drafts, enquiries, enquiry, names };
}

describe("EnquiryReplyDraftService", () => {
  it("saves a draft and reads it back as the person's own", async () => {
    const { service, enquiry } = await setup();
    const saved = await service.save(staff, enquiry.id, "Hello Ada, ");
    expect(saved).toEqual({
      ok: true,
      view: { draft: { body: "Hello Ada, ", savedAt: NOW.toISOString() }, others: [] },
    });
    expect(await service.read(staff, enquiry.id)).toEqual(saved);
  });

  it("keeps one draft per person: a second save replaces the first", async () => {
    const { service, drafts, enquiry } = await setup();
    await service.save(staff, enquiry.id, "First");
    await service.save(staff, enquiry.id, "Second");
    expect(drafts.rows.size).toBe(1);
    const read = await service.read(staff, enquiry.id);
    expect(read.ok && read.view.draft?.body).toBe("Second");
  });

  it("deletes the draft when the text is cleared", async () => {
    const { service, drafts, enquiry } = await setup();
    await service.save(staff, enquiry.id, "Something");
    const cleared = await service.save(staff, enquiry.id, "  \n ");
    expect(cleared).toEqual({ ok: true, view: { draft: null, others: [] } });
    expect(drafts.rows.size).toBe(0);
  });

  it("names a colleague by first name with when they last saved, and never shows their text", async () => {
    const { service, drafts, enquiry, names } = await setup();
    names.set("sam-2", "Sam Carter");
    await drafts.save(enquiry.id, "sam-2", "Private words to the client", minutesAgo(2));
    const read = await service.read(staff, enquiry.id);
    expect(read).toEqual({
      ok: true,
      view: {
        draft: null,
        others: [{ name: "Sam", savedAt: minutesAgo(2).toISOString() }],
      },
    });
    expect(JSON.stringify(read)).not.toContain("Private words");
  });

  it("calls a colleague without a name 'A colleague'", async () => {
    const { service, drafts, enquiry } = await setup();
    await drafts.save(enquiry.id, "sam-2", "x", minutesAgo(1));
    const read = await service.read(staff, enquiry.id);
    expect(read.ok && read.view.others[0]?.name).toBe("A colleague");
  });

  it("does not list a colleague whose last save is older than the window, or the person themselves", async () => {
    const { service, drafts, enquiry } = await setup();
    await drafts.save(enquiry.id, "sam-2", "x", minutesAgo(REPLY_DRAFT_PRESENCE_MINUTES + 1));
    await drafts.save(enquiry.id, "ali-3", "x", minutesAgo(REPLY_DRAFT_PRESENCE_MINUTES - 1));
    await service.save(staff, enquiry.id, "mine");
    const read = await service.read(staff, enquiry.id);
    expect(read.ok && read.view.others.length).toBe(1);
  });

  it("refuses someone who may read the enquiry but not answer it, and saves nothing", async () => {
    const { service, drafts, enquiry } = await setup();
    const viewOnly = { ...staff, canReply: false };
    expect(await service.save(viewOnly, enquiry.id, "x")).toEqual({
      ok: false,
      error: "reply_forbidden",
    });
    expect(await service.read(viewOnly, enquiry.id)).toEqual({
      ok: false,
      error: "reply_forbidden",
    });
    expect(drafts.rows.size).toBe(0);
  });

  it("does not reveal an enquiry the person may not see", async () => {
    const { service, enquiry } = await setup();
    const blind = { ...staff, readsGeneral: false, readsPrivateSale: false };
    expect(await service.read(blind, enquiry.id)).toEqual({
      ok: false,
      error: "enquiry_not_found",
    });
    expect(await service.save(staff, "00000000-0000-4000-8000-000000000000", "x")).toEqual({
      ok: false,
      error: "enquiry_not_found",
    });
  });

  it("takes no new text on a closed enquiry but still shows what was kept", async () => {
    const { service, drafts, enquiries, enquiry } = await setup();
    await service.save(staff, enquiry.id, "Kept");
    const row = enquiries.rows.find((r) => r.id === enquiry.id);
    if (!row) throw new Error("enquiry missing");
    row.status = "closed";
    expect(await service.save(staff, enquiry.id, "More")).toEqual({
      ok: false,
      error: "enquiry_closed",
    });
    expect(drafts.rows.size).toBe(1);
    const read = await service.read(staff, enquiry.id);
    expect(read.ok && read.view.draft?.body).toBe("Kept");
  });

  it("takes no draft on an erased enquiry", async () => {
    const { service, enquiries, enquiry } = await setup();
    const row = enquiries.rows.find((r) => r.id === enquiry.id);
    if (!row) throw new Error("enquiry missing");
    row.email = ERASED_ENQUIRY.email;
    expect(await service.save(staff, enquiry.id, "x")).toEqual({
      ok: false,
      error: "enquiry_erased",
    });
  });

  it("counts saves per person and refuses past the limit, saving nothing more", async () => {
    const seen: Array<[string, number, number]> = [];
    let allowed = true;
    const rateLimits: IRateLimitStore = {
      increment: async (key, limit, windowSec) => {
        seen.push([key, limit, windowSec]);
        return allowed ? { allowed, remaining: 1 } : { allowed, remaining: 0, retryAfterSec: 20 };
      },
    };
    const { service, drafts, enquiry } = await setup(rateLimits);
    expect((await service.save(staff, enquiry.id, "One")).ok).toBe(true);
    expect(seen).toEqual([
      ["rl:enquiry-reply-draft:person:jo-1", REPLY_DRAFT_SAVES_PER_MINUTE, 60],
    ]);
    allowed = false;
    expect(await service.save(staff, enquiry.id, "Two")).toEqual({
      ok: false,
      error: "rate_limited",
      retryAfterSec: 20,
    });
    expect([...drafts.rows.values()].map((r) => r.body)).toEqual(["One"]);
  });

  it("keeps saving when the counter cannot count", async () => {
    const rateLimits: IRateLimitStore = {
      increment: async () => {
        throw new Error("down");
      },
    };
    const { service, enquiry } = await setup(rateLimits);
    expect((await service.save(staff, enquiry.id, "Still saved")).ok).toBe(true);
  });
});
