import { canReplyToEnquiry, canViewEnquiry, firstNameOf } from "@auction/domain";
import type {
  IEnquiryReplyDraftRepository,
  IMarketingEnquiryRepository,
  IUserRepository,
  MarketingEnquiryRecord,
} from "@auction/persistence/interfaces";
import type {
  EnquiryReplyDraftError,
  EnquiryReplyDraftResult,
  EnquiryStaffViewer,
  IEnquiryReplyDrafts,
} from "../interfaces/marketing-enquiry-service.js";
import { enquiryStateRefusal } from "./enquiry-reply.service.js";

/** A colleague counts as writing for this long after their last save. */
export const REPLY_DRAFT_PRESENCE_MINUTES = 15;

const COLLEAGUE = "A colleague";

export type EnquiryReplyDraftServiceDeps = {
  enquiries: Pick<IMarketingEnquiryRepository, "findById">;
  drafts: IEnquiryReplyDraftRepository;
  /** Staff accounts, for the first name shown to colleagues. */
  users: Pick<IUserRepository, "findById">;
  now: () => Date;
};

/**
 * The reply a person has started. Whoever may send a reply may keep a draft of one, under the same
 * rule (`canReplyToEnquiry`) and in the same states of the enquiry: a closed or erased enquiry
 * takes no new draft text. A draft is private to its author; others learn only that it exists, who
 * wrote it and when it was last saved.
 */
export class EnquiryReplyDraftService implements IEnquiryReplyDrafts {
  constructor(private readonly deps: EnquiryReplyDraftServiceDeps) {}

  async read(viewer: EnquiryStaffViewer, enquiryId: string): Promise<EnquiryReplyDraftResult> {
    const enquiry = await this.deps.enquiries.findById(enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };
    // A closed enquiry still shows what is kept, so the person can copy it out; only writing stops.
    return this.view(viewer, enquiry.id);
  }

  async save(
    viewer: EnquiryStaffViewer,
    enquiryId: string,
    body: string,
  ): Promise<EnquiryReplyDraftResult> {
    const enquiry = await this.deps.enquiries.findById(enquiryId);
    const refused = this.refusal(viewer, enquiry);
    if (refused || !enquiry) return refused ?? { ok: false, error: "enquiry_not_found" };
    const stateRefusal = enquiryStateRefusal(enquiry);
    if (stateRefusal) return { ok: false, error: stateRefusal.error as EnquiryReplyDraftError };

    // Nothing but white space is no draft: it is removed, so "Sam is writing" ends when they clear it.
    if (body.trim() === "") {
      await this.deps.drafts.remove(enquiry.id, viewer.userId);
    } else {
      await this.deps.drafts.save(enquiry.id, viewer.userId, body, this.deps.now());
    }
    return this.view(viewer, enquiry.id);
  }

  private refusal(
    viewer: EnquiryStaffViewer,
    enquiry: MarketingEnquiryRecord | null,
  ): { ok: false; error: EnquiryReplyDraftError } | null {
    if (!enquiry || !canViewEnquiry(enquiry, viewer)) {
      return { ok: false, error: "enquiry_not_found" };
    }
    if (!canReplyToEnquiry(enquiry, viewer)) return { ok: false, error: "reply_forbidden" };
    return null;
  }

  private async view(
    viewer: EnquiryStaffViewer,
    enquiryId: string,
  ): Promise<EnquiryReplyDraftResult> {
    const { drafts, now, users } = this.deps;
    const since = new Date(now().getTime() - REPLY_DRAFT_PRESENCE_MINUTES * 60_000);
    const [own, others] = await Promise.all([
      drafts.find(enquiryId, viewer.userId),
      drafts.listOthers(enquiryId, viewer.userId, since),
    ]);
    return {
      ok: true,
      view: {
        draft: own ? { body: own.body, savedAt: own.updatedAt.toISOString() } : null,
        others: await Promise.all(
          others.map(async (other) => ({
            userId: other.userId,
            name: firstNameOf((await users.findById(other.userId))?.name) ?? COLLEAGUE,
            savedAt: other.updatedAt.toISOString(),
          })),
        ),
      },
    };
  }
}
