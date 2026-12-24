/** A person's own saved, unsent reply to an enquiry. */
export type ReplyDraftRecord = {
  body: string;
  updatedAt: Date;
};

/**
 * Someone else who has a reply started on the enquiry. Never carries their text: a colleague's
 * draft is theirs until sent.
 */
export type ReplyDraftPresence = {
  userId: string;
  /** The person's account name; null when the account has none. */
  name: string | null;
  updatedAt: Date;
};

/** Storage for the replies staff have started and not sent: one per person per enquiry. */
export interface IEnquiryReplyDraftRepository {
  /** This person's draft on this enquiry, or null. */
  find(enquiryId: string, userId: string): Promise<ReplyDraftRecord | null>;
  /** Stores the text as this person's draft, replacing the earlier one. */
  save(enquiryId: string, userId: string, body: string, at: Date): Promise<ReplyDraftRecord>;
  /** Deletes this person's draft; nothing when there is none. */
  remove(enquiryId: string, userId: string): Promise<void>;
  /** Other people's drafts saved at or after `since`, most recently saved first. No text. */
  listOthers(enquiryId: string, exceptUserId: string, since: Date): Promise<ReplyDraftPresence[]>;
}
