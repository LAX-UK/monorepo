import { describe, expect, it } from "vitest";
import { enquiryGreeting, enquiryReplySubject, firstNameOf } from "./enquiry-greeting.js";

describe("firstNameOf", () => {
  it("takes the first word", () => {
    expect(firstNameOf("  Alex   Morgan ")).toBe("Alex");
    expect(firstNameOf("Sam")).toBe("Sam");
  });

  it("is null for a missing or blank name", () => {
    expect(firstNameOf(undefined)).toBeNull();
    expect(firstNameOf(null)).toBeNull();
    expect(firstNameOf("   ")).toBeNull();
    expect(firstNameOf("")).toBeNull();
  });
});

describe("enquiryGreeting", () => {
  it("uses the salutation and the first name", () => {
    expect(enquiryGreeting("Daniel Smith", "Dear")).toBe("Dear Daniel,");
    expect(enquiryGreeting("Alex Morgan", "Hello")).toBe("Hello Alex,");
  });

  it("falls back to a plain hello without a name", () => {
    expect(enquiryGreeting(undefined, "Dear")).toBe("Hello,");
    expect(enquiryGreeting("  ", "Hello")).toBe("Hello,");
  });
});

describe("enquiryReplySubject", () => {
  it("is the same on every reply, quoting the reference", () => {
    expect(enquiryReplySubject("E-1042")).toBe("Re: Your enquiry (E-1042)");
  });
});
