import {
  ENQUIRY_BUDGET_BANDS,
  ENQUIRY_CLOSE_REASONS,
  ENQUIRY_CONTACT_PREFERENCES,
  ENQUIRY_INTENTS,
  ENQUIRY_MAX_FILES_PER_DRAFT,
  ENQUIRY_STATUSES,
  ENQUIRY_TIMINGS,
  ENQUIRY_VIEWS,
  QUARANTINE_REVIEW_REASON_MAX,
  QUARANTINE_REVIEW_REASON_MIN,
  departmentBySlug,
} from "@auction/domain";
import { z } from "zod";

/** The topics the public contact form offers. */
export const CONTACT_TOPICS = ["buying", "selling", "shipping", "press", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/** A contact form message as the API takes it. The web form validates the same limits. */
export const contactEnquirySchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().min(1).email().max(254),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(10).max(5000),
  phone: z.string().trim().min(3).max(40).optional(),
  /** The page the form was sent from, as a path (for example `/contact?intent=press`). */
  sourcePage: z.string().trim().max(300).startsWith("/").optional(),
});
export type ContactEnquiryInput = z.infer<typeof contactEnquirySchema>;

export const marketingEnquiryIdParamSchema = z.object({ id: z.string().uuid() });

const emailSchema = z.string().trim().toLowerCase().min(1).email().max(254);
const departmentSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** A slug from the departments list the Sell pages are built from; any other is refused. */
const knownDepartmentSlugSchema = departmentSlugSchema.refine(
  (slug) => departmentBySlug(slug) !== undefined,
  { message: "Unknown department" },
);

/** Who is asking and how to reach them; common to every path. */
const enquirerFields = {
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  phone: z.string().trim().min(3).max(40).optional(),
  contactPreference: z.enum(ENQUIRY_CONTACT_PREFERENCES).default("email"),
  /** The unticked box: true only when the sender asked for news. */
  marketingOptIn: z.boolean().default(false),
  sourcePage: z.string().trim().max(300).startsWith("/").optional(),
};

/**
 * The general contact form. The legacy payload (topic, message, no intent) is this schema with the
 * defaults filled in, so the web app can switch to the structured payload on its own schedule.
 */
export const generalEnquirySchema = z.object({
  intent: z.literal("general"),
  ...enquirerFields,
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(10).max(5000),
});

/**
 * The organisation a private sale enquiry is sent for. The server checks the sender is a member
 * who may act for it before the enquiry is linked, so the id alone grants nothing.
 */
const organisationFields = {
  legalEntityId: z.string().uuid().optional(),
};

/** A seller offering a work privately: the work, where it is and what they have in mind. */
export const privateSaleSellEnquirySchema = z.object({
  intent: z.literal("private_sale_sell"),
  ...enquirerFields,
  ...organisationFields,
  /** A public Sell department slug; routes the enquiry to that department's specialist. */
  departmentSlug: knownDepartmentSlugSchema,
  artist: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
  medium: z.string().trim().min(1).max(200).optional(),
  size: z.string().trim().min(1).max(200).optional(),
  locationTown: z.string().trim().min(1).max(120),
  locationCountry: z.string().trim().min(1).max(120),
  /** In pence; absent when the seller is not sure yet. */
  priceInMindMinor: z.number().int().positive().max(1_000_000_000_000).optional(),
  message: z.string().trim().max(5000).optional(),
  /**
   * The photos and documents uploaded for this enquiry, in the order to show them. Files that did
   * not pass their checks are left out when the enquiry is stored; they never stop it being sent.
   */
  uploadIds: z.array(z.string().uuid()).max(ENQUIRY_MAX_FILES_PER_DRAFT).default([]),
  /** The draft the visitor uploaded under, when they were not signed in. */
  draftToken: z.string().trim().min(1).max(500).optional(),
});

/** A buyer asking to be shown works privately. */
export const privateSaleBuyEnquirySchema = z.object({
  intent: z.literal("private_sale_buy"),
  ...enquirerFields,
  ...organisationFields,
  lookingFor: z.string().trim().min(3).max(2000),
  budgetBand: z.enum(ENQUIRY_BUDGET_BANDS),
  timing: z.enum(ENQUIRY_TIMINGS),
  message: z.string().trim().max(5000).optional(),
});

/**
 * A question about one lot that ended unsold. Only the lot's id is taken from the client: the
 * server loads the lot, checks it is one the lot page offers Enquire for, and stores what it
 * loaded. A lot that is not enquirable (or unknown) makes this a general enquiry, never an error.
 */
export const lotEnquirySchema = z.object({
  intent: z.literal("lot"),
  ...enquirerFields,
  lotId: z.string().uuid(),
  message: z.string().trim().max(5000).optional(),
});

const enquiryPathSchema = z.discriminatedUnion("intent", [
  generalEnquirySchema,
  privateSaleSellEnquirySchema,
  privateSaleBuyEnquirySchema,
  lotEnquirySchema,
]);

/**
 * What `POST /contact-enquiries` accepts: one schema per path, chosen by `intent`. A payload with
 * no intent is the contact form's original shape and is read as a general enquiry.
 */
export const enquiryIntakeSchema = z.preprocess(
  (value) =>
    typeof value === "object" && value !== null && !("intent" in value)
      ? { ...value, intent: "general" }
      : value,
  enquiryPathSchema,
);
export type GeneralEnquiryInput = z.infer<typeof generalEnquirySchema>;
export type PrivateSaleSellEnquiryInput = z.infer<typeof privateSaleSellEnquirySchema>;
export type PrivateSaleBuyEnquiryInput = z.infer<typeof privateSaleBuyEnquirySchema>;
export type LotEnquiryInput = z.infer<typeof lotEnquirySchema>;
/** The payload a client sends: defaults (contact preference, marketing choice, files) may be left out. */
export type EnquiryIntakeWire =
  | z.input<typeof generalEnquirySchema>
  | z.input<typeof privateSaleSellEnquirySchema>
  | z.input<typeof privateSaleBuyEnquirySchema>
  | z.input<typeof lotEnquirySchema>;
export type EnquiryIntakeInput =
  | GeneralEnquiryInput
  | PrivateSaleSellEnquiryInput
  | PrivateSaleBuyEnquiryInput
  | LotEnquiryInput;

/** `POST /contact-enquiries/drafts`: a short-lived token that lets a visitor upload files for one enquiry. */
export const enquiryDraftResponseSchema = z.object({
  draftToken: z.string().min(1),
  expiresAt: z.string().datetime(),
});
export type EnquiryDraftResponse = z.infer<typeof enquiryDraftResponseSchema>;

/** An enquiry as staff address it: the reference staff and senders quote, or its id. */
export const enquiryRefParamSchema = z.object({
  ref: z
    .string()
    .trim()
    .regex(
      /^(?:E-\d{4,}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/,
    ),
});

/** One attachment of an enquiry. */
export const enquiryAttachmentParamSchema = enquiryRefParamSchema.extend({
  attachmentId: z.string().uuid(),
});

/** The Enquiries list: a view, filters on top of it, and a cursor to continue. */
export const adminEnquiryListQuerySchema = z.object({
  view: z.enum(ENQUIRY_VIEWS).default("open"),
  kind: z.enum(ENQUIRY_INTENTS).optional(),
  department: departmentSlugSchema.optional(),
  status: z.enum(ENQUIRY_STATUSES).optional(),
  assignee: z.string().trim().min(1).max(100).optional(),
  /** Matches the sender's name or email, the reference, or the artist or title of the work. */
  q: z.string().trim().min(1).max(80).optional(),
  /** Overrides the view's own order: by when the enquiry arrived. */
  sort: z.enum(["oldest", "newest"]).optional(),
  cursor: z.string().trim().min(1).max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminEnquiryListQuery = z.infer<typeof adminEnquiryListQuerySchema>;

/** One change to an enquiry. `version` is the version the person was looking at. */
export const adminEnquiryPatchSchema = z
  .object({
    version: z.number().int().min(1),
    assignedToUserId: z.string().trim().min(1).max(100).nullable().optional(),
    status: z.enum(ENQUIRY_STATUSES).optional(),
    closeReason: z.enum(ENQUIRY_CLOSE_REASONS).optional(),
    note: z.string().trim().min(1).max(5000).optional(),
  })
  .refine(
    (patch) =>
      patch.assignedToUserId !== undefined ||
      patch.status !== undefined ||
      patch.closeReason !== undefined ||
      patch.note !== undefined,
    { message: "Nothing to change" },
  );
export type AdminEnquiryPatch = z.infer<typeof adminEnquiryPatchSchema>;

/** The most a staff reply may hold, counted in characters (code points), as the draft table does. */
export const ENQUIRY_REPLY_MAX_CHARS = 5000;

/** Control characters other than a line break or tab: never wanted in a plain-text email body. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check that refuses them
const DISALLOWED_BODY_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * A staff reply to the sender of an enquiry. The text is the only thing staff write: the
 * recipient, sender, subject and every header are built by the server, so any other field is
 * refused rather than ignored. `messageId` is made once per send by the browser (a retry reuses
 * it, so one send queues one email). `lastSeenMessageId` is the newest message the person saw
 * on the thread (null when it had none); a newer one makes the send a conflict.
 */
export const adminEnquiryReplySchema = z
  .object({
    messageId: z.string().uuid(),
    lastSeenMessageId: z.string().uuid().nullable(),
    body: z
      .string()
      .transform((text) => text.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, "Write a reply")
          .refine((text) => Array.from(text).length <= ENQUIRY_REPLY_MAX_CHARS, {
            message: `A reply is at most ${ENQUIRY_REPLY_MAX_CHARS} characters`,
          })
          .refine((text) => !DISALLOWED_BODY_CHARS.test(text), {
            message: "The reply holds characters that cannot be sent",
          }),
      ),
  })
  .strict();
export type AdminEnquiryReply = z.infer<typeof adminEnquiryReplySchema>;

/**
 * A reply being written, saved as the person types. Unlike a send it is not trimmed (a space typed
 * at the end is the person's place in the sentence) and it may be empty: an empty draft is no
 * draft, and saving one deletes it.
 */
export const adminEnquiryReplyDraftSchema = z
  .object({
    body: z
      .string()
      .transform((text) => text.replace(/\r\n?/g, "\n"))
      .pipe(
        z
          .string()
          .refine((text) => Array.from(text).length <= ENQUIRY_REPLY_MAX_CHARS, {
            message: `A reply is at most ${ENQUIRY_REPLY_MAX_CHARS} characters`,
          })
          .refine((text) => !DISALLOWED_BODY_CHARS.test(text), {
            message: "The reply holds characters that cannot be sent",
          }),
      ),
  })
  .strict();
export type AdminEnquiryReplyDraft = z.infer<typeof adminEnquiryReplyDraftSchema>;

/** The enquiry and the staff reply to send again: both come from the path, nothing from the body. */
export const adminEnquiryReplyRetryParamSchema = z.object({
  id: z.string().uuid(),
  messageId: z.string().uuid(),
});

/** The whole routing table: a specialist per department and at most one fallback. */
export const adminEnquiryRoutingSchema = z
  .object({
    rules: z
      .array(
        z.object({
          /** Null is the fallback for departments without a rule. */
          departmentSlug: departmentSlugSchema.nullable(),
          assignedToUserId: z.string().trim().min(1).max(100),
        }),
      )
      .max(100),
  })
  .refine(({ rules }) => new Set(rules.map((rule) => rule.departmentSlug)).size === rules.length, {
    message: "Each department, and the fallback, may appear once",
  });
export type AdminEnquiryRoutingInput = z.infer<typeof adminEnquiryRoutingSchema>;

/** One held inbound mail, by its id. */
export const enquiryQuarantineParamSchema = z.object({ id: z.string().uuid() });

/** Held inbound mail: waiting for review (the default) or already attached or discarded. */
export const adminEnquiryQuarantineListQuerySchema = z.object({
  view: z.enum(["pending", "reviewed"]).default("pending"),
  cursor: z.string().trim().min(1).max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminEnquiryQuarantineListQuery = z.infer<typeof adminEnquiryQuarantineListQuerySchema>;

/**
 * Why staff attach or discard a held mail, in their own words; kept in the audit trail. Plain
 * text on one line or a few, 3 to 500 characters.
 */
export const adminEnquiryQuarantineReviewReasonSchema = z
  .string()
  .trim()
  .min(QUARANTINE_REVIEW_REASON_MIN)
  .max(QUARANTINE_REVIEW_REASON_MAX);

/**
 * Attach a held mail to one enquiry: the one its reply address named, or one staff pick by
 * reference. Exactly one enquiry per held mail, with the reason for attaching it. A mail whose
 * sender is not verified as the enquiry's client is attached only with `confirmSenderNotVerified`.
 */
export const adminEnquiryQuarantineAttachSchema = z.object({
  enquiryReference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^E-\d{4,}$/),
  reason: adminEnquiryQuarantineReviewReasonSchema,
  confirmSenderNotVerified: z.boolean().default(false),
});
export type AdminEnquiryQuarantineAttach = z.infer<typeof adminEnquiryQuarantineAttachSchema>;

/** Discard a held mail, with the reason for discarding it. */
export const adminEnquiryQuarantineDiscardSchema = z.object({
  reason: adminEnquiryQuarantineReviewReasonSchema,
});
export type AdminEnquiryQuarantineDiscard = z.infer<typeof adminEnquiryQuarantineDiscardSchema>;
