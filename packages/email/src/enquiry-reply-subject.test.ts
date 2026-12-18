import { describe, expect, it } from "vitest";
import { enquiryReplySubject } from "./enquiry-reply-subject.js";

describe("enquiryReplySubject", () => {
  it("is the same on every reply, quoting the reference", () => {
    expect(enquiryReplySubject("E-1042")).toBe("Re: Your enquiry (E-1042)");
  });
});
