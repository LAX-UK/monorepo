import type {
  EnquiryAssignee,
  EnquiryListItem,
  EnquiryView,
} from "@/lib/data/http/admin-enquiries.schema";

export const ASSIGNEES: EnquiryAssignee[] = [
  { id: "u-sofia", name: "Sofia Okafor" },
  { id: "u-tom", name: "Tom Reid" },
];

export const COUNTS = { new: 4, in_progress: 2, waiting_on_client: 1, converted: 0, closed: 7 };

/** A new private sale enquiry from a guest, with the work and its files. */
export const sellEnquiry: EnquiryView = {
  id: "00000000-0000-4000-8000-000000001042",
  reference: "E-1042",
  intent: "private_sale_sell",
  topic: "selling",
  topicLabel: "Sell privately",
  name: "Daniel Price",
  email: "daniel.price@example.com",
  phone: "07700 900123",
  message: "Inherited from my mother, bought from the artist's dealer in 1998.",
  sourcePage: "/sell/private-sales",
  status: "new",
  closeReason: null,
  departmentSlug: "paintings",
  assignedToUserId: "u-sofia",
  userId: null,
  legalEntityId: null,
  marketingOptIn: false,
  version: 3,
  receivedAt: "2026-11-02T09:14:00.000Z",
  handledAt: null,
  replyDueAt: "2026-11-04T09:14:00.000Z",
  nextStatuses: ["in_progress", "waiting_on_client", "closed"],
  lot: null,
  privateSale: {
    artist: "Iris Calder",
    title: "Low tide at Maldon",
    medium: "Oil on board",
    size: "61 × 76 cm",
    locationTown: "London",
    locationCountry: "UK",
    priceInMindMinor: 4500000,
    lookingFor: null,
    budgetBand: null,
    timing: null,
    contactPreference: "email",
  },
  attachments: [
    { id: "a1", uploadObjectId: "o1", kind: "image", position: 0 },
    { id: "a2", uploadObjectId: "o2", kind: "document", position: 1 },
  ],
  notes: [
    {
      id: "n1",
      authorUserId: "u-sofia",
      body: "Strong period for Calder.",
      createdAt: "2026-11-02T10:02:00.000Z",
    },
  ],
  replies: [],
  staffReplies: [],
  staffReplyAccess: "off",
  replyAddressBlocked: false,
  replySignature: null,
  awaitingReplySince: null,
};

/** A client's emailed reply, matched by its reply address, with one file named. */
export const emailReply: EnquiryView["replies"][number] = {
  id: "r1",
  receivedAt: "2026-11-03T08:40:00.000Z",
  subject: "Re: Your enquiry E-1042",
  body: "Thank you. Tuesday afternoon works for a viewing.\nThe frame has a small chip on the corner.",
  attachments: [{ name: "corner-detail.jpg", contentType: "image/jpeg", sizeBytes: 2_150_000 }],
  matchedBy: "token",
  spfResult: "pass",
  dkimResult: "pass",
  heldReason: null,
  reviewReason: null,
  senderVerified: true,
  fromOtherAddress: false,
};

/**
 * Held email staff attached although its sender is not verified: it came from another address
 * (a colleague forwarding), with the reason the person gave.
 */
export const attachedUnverifiedReply: EnquiryView["replies"][number] = {
  id: "r2",
  receivedAt: "2026-11-04T09:15:00.000Z",
  subject: "Fwd: Your enquiry E-1042",
  body: "Forwarding on behalf of Daniel: the frame measurements are 62 x 48 cm.",
  attachments: [],
  matchedBy: "staff",
  spfResult: "pass",
  dkimResult: "none",
  heldReason: "sender_mismatch",
  reviewReason: "Daniel confirmed by phone that his assistant sent it",
  senderVerified: false,
  fromOtherAddress: true,
};

/** The same enquiry after the client replied by email: waiting for an answer. */
export const repliedEnquiry: EnquiryView = {
  ...sellEnquiry,
  status: "in_progress",
  nextStatuses: ["waiting_on_client", "closed"],
  version: 4,
  replies: [emailReply],
  awaitingReplySince: "2026-11-03T08:40:00.000Z",
};

export const buyEnquiry: EnquiryView = {
  ...sellEnquiry,
  id: "00000000-0000-4000-8000-000000001041",
  reference: "E-1041",
  intent: "private_sale_buy",
  topicLabel: "Buy privately",
  name: "Marlow Collection Ltd",
  departmentSlug: null,
  userId: "client-9",
  status: "in_progress",
  nextStatuses: ["waiting_on_client", "closed", "converted"],
  privateSale: {
    artist: null,
    title: null,
    medium: null,
    size: null,
    locationTown: null,
    locationCountry: null,
    priceInMindMinor: null,
    lookingFor: "A Modern British landscape for a hallway.",
    budgetBand: "10000_to_50000",
    timing: "within_3_months",
    contactPreference: "either",
  },
  attachments: [],
  notes: [],
};

export const closedEnquiry: EnquiryView = {
  ...sellEnquiry,
  reference: "E-1020",
  status: "closed",
  closeReason: "not_a_fit",
  handledAt: "2026-11-02T12:00:00.000Z",
  nextStatuses: ["in_progress"],
};

export const convertedEnquiry: EnquiryView = {
  ...sellEnquiry,
  reference: "E-1015",
  status: "converted",
  handledAt: "2026-11-02T12:00:00.000Z",
  nextStatuses: [],
};

export const listItem = (patch: Partial<EnquiryListItem> = {}): EnquiryListItem => ({
  id: "id-1042",
  reference: "E-1042",
  intent: "private_sale_sell",
  topicLabel: "Sell privately",
  subject: null,
  name: "Daniel Price",
  maskedEmail: "d•••@example.com",
  hasAccount: false,
  departmentSlug: "paintings",
  assignedToUserId: "u-sofia",
  status: "new",
  receivedAt: "2026-11-02T09:14:00.000Z",
  replyDueAt: "2026-11-04T09:14:00.000Z",
  awaitingReplySince: null,
  version: 3,
  ...patch,
});

/** A lot enquiry: the lot as it was sent, still not sold. */
export const lotEnquiry: EnquiryView = {
  ...sellEnquiry,
  id: "00000000-0000-4000-8000-000000001050",
  reference: "E-1050",
  intent: "lot",
  topic: "buying",
  topicLabel: "Lot",
  name: "Helen Marsh",
  email: "helen.marsh@example.com",
  phone: null,
  message: "Is the frame original, and could I see it before the weekend?",
  sourcePage: "/lot/untitled-blue/5d1f2f0e-8a52-4c33-9c53-0c7a1b7d9e11",
  status: "new",
  departmentSlug: "modern-and-post-war-art",
  privateSale: null,
  attachments: [],
  notes: [],
  lot: {
    lotId: "5d1f2f0e-8a52-4c33-9c53-0c7a1b7d9e11",
    lotNumber: 12,
    title: "Untitled (Blue)",
    artistName: "Jane Doe",
    saleId: "3c2e0b64-6f9c-4a52-8f67-2f5a36a4f001",
    saleTitle: "Modern and Post-War Art",
    estimateLowMinor: 200000,
    estimateHighMinor: 300000,
    estimateCurrency: "GBP",
    picturePath: "/lot-12.jpg",
    now: { kind: "not_sold" },
  },
};

/** A staff reply on the thread, as the API reports it. Override what a case is about. */
export const staffReply = (
  patch: Partial<EnquiryView["staffReplies"][number]> = {},
): EnquiryView["staffReplies"][number] => ({
  id: "00000000-0000-4000-8000-0000000000a1",
  outboxId: "00000000-0000-4000-8000-0000000000b1",
  sentByUserId: "u-sofia",
  sentAt: "2026-11-03T09:30:00.000Z",
  body: "Thank you. Tuesday at 2pm is booked for the viewing.",
  status: "delivered",
  reportedAsSpam: false,
  canRetry: false,
  ...patch,
});

/** The record with staff replies on and this person allowed to answer. */
export const answerableEnquiry: EnquiryView = {
  ...repliedEnquiry,
  status: "in_progress",
  staffReplyAccess: "can_reply",
  replySignature: { name: "Sofia", team: "Client services" },
};
