import type { TemplateDomainSlice } from "./shared.js";

const names = ["bid-enquiry-received", "bid-enquiry-reply"] as const;

type EnquiryTemplateName = (typeof names)[number];

type EnquiryTemplateVars = {
  /** The sender's copy of an enquiry sent on lax bid: its reference and when to expect a reply. */
  "bid-enquiry-received": {
    /** What the sender quotes: E-1042. */
    reference: string;
    recipientName?: string | undefined;
    kind: "sell" | "buy" | "general" | "lot";
    /** The contact form topic of a general enquiry ("Press"). */
    topicLabel?: string | undefined;
    /** The department a seller chose. */
    departmentLabel?: string | undefined;
    /** The artist and title a seller named, or the lot a lot enquiry is about. Never a price. */
    work?: string | undefined;
    /** How many photos and documents arrived with a seller's enquiry. */
    photoCount?: number | undefined;
    /** ISO time by which the sender was promised a reply. */
    replyBy: string;
    /** The privacy notice, for the footer. */
    privacyUrl: string;
    /** Where the sender writes to add something, quoting the reference. */
    contactEmail: string;
    /** This thread's reply address, when replies by email are on: the sender's answer is filed on the enquiry. */
    replyTo?: string | undefined;
  };
  /**
   * A staff answer to an enquiry, sent as lax bid. The server fills every field: staff write only
   * `body`. The sender sets the headers from `replyTo`, `inReplyTo` and `references`.
   */
  "bid-enquiry-reply": {
    /** What the client quotes: E-1042. */
    reference: string;
    recipientName?: string | undefined;
    /** The staff member's plain-text answer. Line breaks are kept; `https://` links are made clickable. */
    body: string;
    /** The staff member's first name. Never a surname, phone or direct email. */
    signatureName: string;
    /** The staff role label ("Client services"); the email adds ", lax bid". */
    signatureTeam: string;
    /** The client's latest message, quoted back to them (at most 1,000 characters are shown). */
    quotedText?: string | undefined;
    /** ISO time of the quoted message. */
    quotedAt?: string | undefined;
    /** The privacy notice, for the footer. */
    privacyUrl: string;
    /** This thread's reply address: the client's answer is filed on the enquiry. */
    replyTo: string;
    /** The RFC `Message-ID` of the client's latest message (or the acknowledgement's). One `<…@…>` id. */
    inReplyTo?: string | undefined;
    /** The acknowledgement's id, then the thread's ids, oldest first. At most 10 `<…@…>` ids. */
    references?: string[] | undefined;
  };
};

export const enquiryTemplates = {
  names,
  vars: {} as EnquiryTemplateVars,
  recipientResolution: { "bid-enquiry-received": "snapshot", "bid-enquiry-reply": "snapshot" },
} satisfies TemplateDomainSlice<EnquiryTemplateName, EnquiryTemplateVars>;

export type { EnquiryTemplateName, EnquiryTemplateVars };
