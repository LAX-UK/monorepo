import { describe, expect, it } from "vitest";
import {
  ENQUIRY_REPLY_DELIVERY_STATUSES,
  type ReplyDeliveryEventType,
  type ReplyOutboxStatus,
  type ReplyRetryFacts,
  canRetryEnquiryReply,
  enquiryReplyDeliveryStatus,
} from "./marketing-enquiry-reply-delivery.js";

const EVENT_TYPES: ReplyDeliveryEventType[] = [
  "delivered",
  "bounce",
  "soft_bounce",
  "complaint",
  "open",
  "click",
  "unsubscribe",
];

describe("enquiryReplyDeliveryStatus", () => {
  it("is Sending while queued or being sent, whatever reports exist", () => {
    for (const status of ["pending", "sending"] as ReplyOutboxStatus[]) {
      expect(enquiryReplyDeliveryStatus(status, [])).toBe("sending");
      expect(enquiryReplyDeliveryStatus(status, ["delivered", "bounce"])).toBe("sending");
    }
  });

  it("is Blocked for a suppressed row and Not sent for a failed, unaccepted one, whatever reports exist", () => {
    for (const events of [[], EVENT_TYPES]) {
      expect(enquiryReplyDeliveryStatus("suppressed", events)).toBe("blocked");
      expect(enquiryReplyDeliveryStatus("failed", events)).toBe("not_sent");
    }
  });

  it("is Sent when the email was accepted and nothing has been reported", () => {
    expect(enquiryReplyDeliveryStatus("sent", [])).toBe("sent");
  });

  it("is Delivered for a delivery report and for reports that only follow delivery", () => {
    for (const type of ["delivered", "complaint", "open", "click"] as const) {
      expect(enquiryReplyDeliveryStatus("sent", [type])).toBe("delivered");
    }
  });

  it("does not take an unsubscribe as delivery evidence", () => {
    expect(enquiryReplyDeliveryStatus("sent", ["unsubscribe"])).toBe("sent");
    expect(enquiryReplyDeliveryStatus("sent", ["unsubscribe", "soft_bounce"])).toBe("delayed");
    expect(enquiryReplyDeliveryStatus("sent", ["unsubscribe", "delivered"])).toBe("delivered");
  });

  it("reads a failed row the provider accepted from its reports, never as Not sent", () => {
    expect(enquiryReplyDeliveryStatus("failed", [], true)).toBe("sent");
    expect(enquiryReplyDeliveryStatus("failed", ["delivered"], true)).toBe("delivered");
    expect(enquiryReplyDeliveryStatus("failed", ["soft_bounce"], true)).toBe("delayed");
    expect(enquiryReplyDeliveryStatus("failed", ["delivered", "bounce"], true)).toBe("bounced");
    expect(enquiryReplyDeliveryStatus("failed", ["unsubscribe"], true)).toBe("sent");
    // Not accepted: still Not sent.
    expect(enquiryReplyDeliveryStatus("failed", ["delivered"], false)).toBe("not_sent");
  });

  it("is Delayed on a soft bounce alone, and Delivered once it gets through", () => {
    expect(enquiryReplyDeliveryStatus("sent", ["soft_bounce"])).toBe("delayed");
    expect(enquiryReplyDeliveryStatus("sent", ["soft_bounce", "soft_bounce"])).toBe("delayed");
    expect(enquiryReplyDeliveryStatus("sent", ["soft_bounce", "delivered"])).toBe("delivered");
    expect(enquiryReplyDeliveryStatus("sent", ["delivered", "soft_bounce"])).toBe("delivered");
  });

  it("is Bounced on a hard bounce, in any order and with any other report", () => {
    expect(enquiryReplyDeliveryStatus("sent", ["bounce"])).toBe("bounced");
    expect(enquiryReplyDeliveryStatus("sent", ["delivered", "bounce"])).toBe("bounced");
    expect(enquiryReplyDeliveryStatus("sent", ["bounce", "delivered"])).toBe("bounced");
    expect(enquiryReplyDeliveryStatus("sent", ["soft_bounce", "bounce"])).toBe("bounced");
  });

  it("gives a named status for every outbox state and report", () => {
    const outbox: ReplyOutboxStatus[] = ["pending", "sending", "sent", "failed", "suppressed"];
    for (const status of outbox) {
      for (const events of [[], ...EVENT_TYPES.map((t) => [t])]) {
        expect(ENQUIRY_REPLY_DELIVERY_STATUSES).toContain(
          enquiryReplyDeliveryStatus(status, events),
        );
      }
    }
  });
});

describe("canRetryEnquiryReply", () => {
  const allowed: ReplyRetryFacts = {
    viewerMayReply: true,
    enquiryOpen: true,
    threadAddressValid: true,
    outboxStatus: "failed",
    acceptedByProvider: false,
    contentRetained: true,
    addressUnchanged: true,
    addressSuppressed: false,
  };

  it("allows a failed, unaccepted email that can still be sent to its address", () => {
    expect(canRetryEnquiryReply(allowed)).toBe(true);
  });

  it("refuses when any one rule fails", () => {
    const broken: Partial<ReplyRetryFacts>[] = [
      { viewerMayReply: false },
      { enquiryOpen: false },
      { threadAddressValid: false },
      { acceptedByProvider: true },
      { contentRetained: false },
      { addressUnchanged: false },
      { addressSuppressed: true },
    ];
    for (const change of broken)
      expect(canRetryEnquiryReply({ ...allowed, ...change })).toBe(false);
  });

  it("refuses every outbox state but failed", () => {
    for (const outboxStatus of ["pending", "sending", "sent", "suppressed"] as const) {
      expect(canRetryEnquiryReply({ ...allowed, outboxStatus })).toBe(false);
    }
  });
});
