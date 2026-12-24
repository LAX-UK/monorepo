import { DEPARTMENTS } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  adminEnquiryListQuerySchema,
  adminEnquiryPatchSchema,
  adminEnquiryReplyDraftSchema,
  adminEnquiryReplyRetryParamSchema,
  adminEnquiryReplySchema,
  adminEnquiryRoutingSchema,
  enquiryAttachmentParamSchema,
  enquiryIntakeSchema,
  enquiryRefParamSchema,
} from "./marketing-enquiry.js";

const person = { name: "Ada Lovelace", email: "  ADA@example.com ", phone: "+44 20 7946 0000" };

describe("enquiryIntakeSchema: lot enquiry", () => {
  const lotId = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";

  it("takes the lot id, the sender and an optional message", () => {
    const parsed = enquiryIntakeSchema.parse({ intent: "lot", ...person, lotId });
    expect(parsed).toMatchObject({
      intent: "lot",
      lotId,
      email: "ada@example.com",
      marketingOptIn: false,
      contactPreference: "email",
    });
    expect(
      enquiryIntakeSchema.parse({ intent: "lot", ...person, lotId, message: " Is it available? " }),
    ).toMatchObject({ message: "Is it available?" });
  });

  it("refuses a missing or malformed lot id, and a message that is too long", () => {
    expect(enquiryIntakeSchema.safeParse({ intent: "lot", ...person }).success).toBe(false);
    expect(enquiryIntakeSchema.safeParse({ intent: "lot", ...person, lotId: "12" }).success).toBe(
      false,
    );
    expect(
      enquiryIntakeSchema.safeParse({ intent: "lot", ...person, lotId, message: "x".repeat(5001) })
        .success,
    ).toBe(false);
  });

  it("does not take the lot's details from the client", () => {
    const parsed = enquiryIntakeSchema.parse({
      intent: "lot",
      ...person,
      lotId,
      title: "Forged",
      departmentSlug: "motor-cars",
    });
    expect(parsed).not.toHaveProperty("title");
    expect(parsed).not.toHaveProperty("departmentSlug");
  });

  it("is a kind staff can filter the list by", () => {
    expect(adminEnquiryListQuerySchema.parse({ kind: "lot" }).kind).toBe("lot");
  });
});

describe("enquiryIntakeSchema", () => {
  it("reads the original contact form payload as a general enquiry", () => {
    const parsed = enquiryIntakeSchema.parse({
      ...person,
      topic: "press",
      message: "A question about the next sale.",
      sourcePage: "/contact?intent=press",
    });
    expect(parsed).toMatchObject({
      intent: "general",
      email: "ada@example.com",
      topic: "press",
      marketingOptIn: false,
      contactPreference: "email",
    });
  });

  it("accepts a seller's enquiry with the work, place and an unsure price", () => {
    const parsed = enquiryIntakeSchema.parse({
      ...person,
      intent: "private_sale_sell",
      departmentSlug: "paintings",
      artist: "David Hockney",
      title: "Pool study",
      locationTown: "Bath",
      locationCountry: "United Kingdom",
      marketingOptIn: true,
    });
    expect(parsed).toMatchObject({ intent: "private_sale_sell", marketingOptIn: true });
    expect(parsed).not.toHaveProperty("priceInMindMinor");
  });

  it("takes the uploaded files and the draft token on a seller's enquiry", () => {
    const uploadIds = [
      "6f1c2f60-6a0a-4a53-9a2a-1c9f8f0e9a11",
      "6f1c2f60-6a0a-4a53-9a2a-1c9f8f0e9a12",
    ];
    const sell = {
      ...person,
      intent: "private_sale_sell",
      departmentSlug: "paintings",
      artist: "Iris Calder",
      title: "Low tide at Maldon",
      locationTown: "London",
      locationCountry: "UK",
    };
    expect(enquiryIntakeSchema.parse({ ...sell, uploadIds, draftToken: "abc.def" })).toMatchObject({
      uploadIds,
      draftToken: "abc.def",
    });
    expect(enquiryIntakeSchema.parse(sell)).toMatchObject({ uploadIds: [] });
    const nine = Array.from(
      { length: 9 },
      (_, i) => `6f1c2f60-6a0a-4a53-9a2a-1c9f8f0e9a${String(i).padStart(2, "0")}`,
    );
    expect(enquiryIntakeSchema.safeParse({ ...sell, uploadIds: nine }).success).toBe(false);
    expect(enquiryIntakeSchema.safeParse({ ...sell, uploadIds: ["not-an-id"] }).success).toBe(
      false,
    );
  });

  it("takes the organisation a private sale enquiry is sent for", () => {
    const buy = {
      ...person,
      intent: "private_sale_buy",
      lookingFor: "Post-war British painting",
      budgetBand: "50000_to_250000",
      timing: "no_rush",
    };
    const legalEntityId = "6f1c2f60-6a0a-4a53-9a2a-1c9f8f0e9a11";
    expect(enquiryIntakeSchema.parse({ ...buy, legalEntityId })).toMatchObject({ legalEntityId });
    expect(enquiryIntakeSchema.safeParse({ ...buy, legalEntityId: "marlow" }).success).toBe(false);
    // A general enquiry has no organisation to name.
    const general = enquiryIntakeSchema.parse({
      ...person,
      topic: "press",
      message: "A question about the next sale.",
      legalEntityId,
    });
    expect(general).not.toHaveProperty("legalEntityId");
  });

  it("accepts a buyer's enquiry with a budget band and timing", () => {
    expect(
      enquiryIntakeSchema.safeParse({
        ...person,
        intent: "private_sale_buy",
        lookingFor: "Post-war British painting",
        budgetBand: "50000_to_250000",
        timing: "within_3_months",
      }).success,
    ).toBe(true);
  });

  const sellWith = (departmentSlug: string) => ({
    ...person,
    intent: "private_sale_sell",
    departmentSlug,
    artist: "A",
    title: "B",
    locationTown: "C",
    locationCountry: "D",
  });

  it.each(DEPARTMENTS.map((department) => department.slug))("accepts the %s department", (slug) => {
    expect(enquiryIntakeSchema.safeParse(sellWith(slug)).success).toBe(true);
  });

  it.each(["modern-british", "prints", "not-a-department", "paintings-"])(
    "refuses %j as a department",
    (slug) => {
      expect(enquiryIntakeSchema.safeParse(sellWith(slug)).success).toBe(false);
    },
  );

  it.each([
    [
      "a seller with no department",
      {
        intent: "private_sale_sell",
        artist: "A",
        title: "B",
        locationTown: "C",
        locationCountry: "D",
      },
    ],
    [
      "a department that is not a slug",
      {
        intent: "private_sale_sell",
        departmentSlug: "Modern British",
        artist: "A",
        title: "B",
        locationTown: "C",
        locationCountry: "D",
      },
    ],
    [
      "a buyer with an unknown budget band",
      { intent: "private_sale_buy", lookingFor: "A Riley", budgetBand: "lots", timing: "urgent" },
    ],
    ["an unknown path", { intent: "auction", message: "A message long enough" }],
    [
      "a price of zero",
      {
        intent: "private_sale_sell",
        departmentSlug: "fine-prints",
        artist: "A",
        title: "B",
        locationTown: "C",
        locationCountry: "D",
        priceInMindMinor: 0,
      },
    ],
  ])("refuses %s", (_label, body) => {
    expect(enquiryIntakeSchema.safeParse({ ...person, ...body }).success).toBe(false);
  });
});

describe("staff enquiry schemas", () => {
  it("takes a reference or an id", () => {
    expect(enquiryRefParamSchema.safeParse({ ref: "E-1042" }).success).toBe(true);
    expect(
      enquiryRefParamSchema.safeParse({ ref: "00000000-0000-4000-8000-000000000004" }).success,
    ).toBe(true);
    expect(enquiryRefParamSchema.safeParse({ ref: "1042" }).success).toBe(false);
  });

  it("defaults the list to the open view and caps the page size", () => {
    expect(adminEnquiryListQuerySchema.parse({})).toMatchObject({ view: "open", limit: 25 });
    expect(adminEnquiryListQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
    expect(adminEnquiryListQuerySchema.safeParse({ view: "mine" }).success).toBe(false);
  });

  it("takes a trimmed search and an arrival order, and refuses an empty search or another order", () => {
    expect(adminEnquiryListQuerySchema.parse({ q: "  riley ", sort: "oldest" })).toMatchObject({
      q: "riley",
      sort: "oldest",
    });
    expect(adminEnquiryListQuerySchema.safeParse({ q: "   " }).success).toBe(false);
    expect(adminEnquiryListQuerySchema.safeParse({ q: "x".repeat(81) }).success).toBe(false);
    expect(adminEnquiryListQuerySchema.safeParse({ sort: "name" }).success).toBe(false);
  });

  it("addresses an attachment by enquiry reference and file id", () => {
    const id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect(
      enquiryAttachmentParamSchema.safeParse({ ref: "E-1042", attachmentId: id }).success,
    ).toBe(true);
    expect(
      enquiryAttachmentParamSchema.safeParse({ ref: "E-1042", attachmentId: "../x" }).success,
    ).toBe(false);
  });

  it("needs a version and at least one change", () => {
    expect(adminEnquiryPatchSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(adminEnquiryPatchSchema.safeParse({ note: "Called, left a message" }).success).toBe(
      false,
    );
    expect(adminEnquiryPatchSchema.safeParse({ version: 2, assignedToUserId: null }).success).toBe(
      true,
    );
  });

  it("allows each department and the fallback once", () => {
    const rule = (departmentSlug: string | null) => ({ departmentSlug, assignedToUserId: "u1" });
    expect(
      adminEnquiryRoutingSchema.safeParse({ rules: [rule("paintings"), rule(null)] }).success,
    ).toBe(true);
    expect(
      adminEnquiryRoutingSchema.safeParse({ rules: [rule("paintings"), rule("paintings")] })
        .success,
    ).toBe(false);
    expect(adminEnquiryRoutingSchema.safeParse({ rules: [rule(null), rule(null)] }).success).toBe(
      false,
    );
  });
});

describe("adminEnquiryReplySchema", () => {
  const messageId = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
  const lastSeenMessageId = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a2";
  const valid = { messageId, lastSeenMessageId, body: "Thank you.\r\nSee you Thursday." };

  it("takes the text, trims it and keeps line breaks as \\n", () => {
    expect(adminEnquiryReplySchema.parse({ ...valid, body: "  Hello\r\nthere \r\n" }).body).toBe(
      "Hello\nthere",
    );
  });

  it("takes null for a thread with no message yet", () => {
    expect(adminEnquiryReplySchema.safeParse({ ...valid, lastSeenMessageId: null }).success).toBe(
      true,
    );
    expect(adminEnquiryReplySchema.safeParse({ messageId, body: "x" }).success).toBe(false);
  });

  it("refuses an empty reply and one over 5,000 characters, counting an emoji once", () => {
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: " \n " }).success).toBe(false);
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "a".repeat(5000) }).success).toBe(
      true,
    );
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "a".repeat(5001) }).success).toBe(
      false,
    );
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "😀".repeat(5000) }).success).toBe(
      true,
    );
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "😀".repeat(5001) }).success).toBe(
      false,
    );
  });

  it("refuses control characters but keeps tabs and line breaks", () => {
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "a\u0000b" }).success).toBe(false);
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "a\u001bb" }).success).toBe(false);
    expect(adminEnquiryReplySchema.safeParse({ ...valid, body: "a\tb\nc" }).success).toBe(true);
  });

  it("refuses a malformed id", () => {
    expect(adminEnquiryReplySchema.safeParse({ ...valid, messageId: "1" }).success).toBe(false);
    expect(adminEnquiryReplySchema.safeParse({ ...valid, lastSeenMessageId: "x" }).success).toBe(
      false,
    );
  });

  it("refuses any field that could name a recipient or a header", () => {
    for (const extra of [
      { to: "x@example.com" },
      { cc: "x@example.com" },
      { bcc: "x@example.com" },
      { email: "x@example.com" },
      { subject: "Hello" },
      { replyTo: "x@example.com" },
      { headers: [{ Name: "X", Value: "1" }] },
      { inReplyTo: "<a@b.example>" },
    ]) {
      expect(adminEnquiryReplySchema.safeParse({ ...valid, ...extra }).success).toBe(false);
    }
  });
});

describe("adminEnquiryReplyRetryParamSchema", () => {
  const id = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
  const messageId = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a2";

  it("takes two ids", () => {
    expect(adminEnquiryReplyRetryParamSchema.parse({ id, messageId })).toEqual({ id, messageId });
  });

  it("refuses an id that is not a uuid, or a missing one", () => {
    expect(adminEnquiryReplyRetryParamSchema.safeParse({ id: "x", messageId }).success).toBe(false);
    expect(adminEnquiryReplyRetryParamSchema.safeParse({ id, messageId: "x" }).success).toBe(false);
    expect(adminEnquiryReplyRetryParamSchema.safeParse({ id }).success).toBe(false);
  });
});

describe("adminEnquiryReplyDraftSchema", () => {
  it("keeps the text as typed, spaces at the end included, with line breaks as \\n", () => {
    expect(adminEnquiryReplyDraftSchema.parse({ body: "Hello\r\nthere \r\n " }).body).toBe(
      "Hello\nthere \n ",
    );
  });

  it("takes an empty text: that is a draft cleared", () => {
    expect(adminEnquiryReplyDraftSchema.parse({ body: "" }).body).toBe("");
  });

  it("refuses more than 5,000 characters, counted as people count them", () => {
    expect(adminEnquiryReplyDraftSchema.safeParse({ body: "😀".repeat(5000) }).success).toBe(true);
    expect(adminEnquiryReplyDraftSchema.safeParse({ body: "a".repeat(5001) }).success).toBe(false);
  });

  it("refuses control characters, a missing text and any other field", () => {
    expect(adminEnquiryReplyDraftSchema.safeParse({ body: "a\u0000b" }).success).toBe(false);
    expect(adminEnquiryReplyDraftSchema.safeParse({}).success).toBe(false);
    expect(adminEnquiryReplyDraftSchema.safeParse({ body: "a", to: "x@example.com" }).success).toBe(
      false,
    );
  });
});
