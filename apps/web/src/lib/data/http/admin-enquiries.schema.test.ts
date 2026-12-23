import { sellEnquiry } from "@/components/admin/enquiries/enquiry.fixture";
import { describe, expect, it } from "vitest";
import { enquiryViewSchema } from "./admin-enquiries.schema";

/**
 * The web image can be deployed before the API image. An API that does not know about staff
 * replies yet sends none of these fields, and every enquiry must render as it always did.
 */
describe("enquiryViewSchema across a deploy", () => {
  const {
    staffReplies: _replies,
    staffReplyAccess: _access,
    replyAddressBlocked: _blocked,
    replySignature: _signature,
    ...oldShape
  } = sellEnquiry;

  it("reads an old-shape payload with staff replies off", () => {
    const view = enquiryViewSchema.parse(oldShape);
    expect(view.staffReplyAccess).toBe("off");
    expect(view.staffReplies).toEqual([]);
    expect(view.replyAddressBlocked).toBe(false);
    expect(view.replySignature).toBeNull();
    expect(view.reference).toBe(sellEnquiry.reference);
  });

  it("reads the new shape as it is sent", () => {
    const view = enquiryViewSchema.parse({
      ...oldShape,
      staffReplyAccess: "can_reply",
      replyAddressBlocked: true,
      replySignature: { name: "Sam", team: "Client services" },
      staffReplies: [
        {
          id: "m-1",
          outboxId: null,
          sentByUserId: "u-1",
          sentAt: "2026-11-03T09:30:00.000Z",
          body: "Thank you.",
          status: "delivered",
          canRetry: false,
        },
      ],
    });
    expect(view.staffReplyAccess).toBe("can_reply");
    expect(view.replyAddressBlocked).toBe(true);
    expect(view.replySignature).toEqual({ name: "Sam", team: "Client services" });
    expect(view.staffReplies).toHaveLength(1);
  });
});
