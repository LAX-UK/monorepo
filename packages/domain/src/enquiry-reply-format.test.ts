import { describe, expect, it } from "vitest";
import { firstNameOf } from "./consignment-inbox.js";
import {
  ENQUIRY_REPLY_MAX_QUOTE_LENGTH,
  enquiryGreeting,
  enquiryReplyLineSegments,
  enquiryReplyQuoteIntro,
  enquiryReplyQuotedExcerpt,
  enquiryReplySignatureOf,
  enquiryReplySubject,
  enquiryReplyTextLines,
  enquirySignatureTeamOf,
  normaliseEnquiryReplyBody,
} from "./enquiry-reply-format.js";

describe("firstNameOf", () => {
  it("is the first word of the name", () => {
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
  it("uses the first name with the salutation", () => {
    expect(enquiryGreeting("Daniel Smith", "Dear")).toBe("Dear Daniel,");
    expect(enquiryGreeting("Alex Morgan", "Hello")).toBe("Hello Alex,");
  });

  it("says Hello with no usable name", () => {
    expect(enquiryGreeting(undefined, "Dear")).toBe("Hello,");
    expect(enquiryGreeting("  ", "Hello")).toBe("Hello,");
  });
});

describe("enquiryReplySubject", () => {
  it("is the same on every reply, quoting the reference", () => {
    expect(enquiryReplySubject("E-1042")).toBe("Re: Your enquiry (E-1042)");
  });
});

describe("the signature", () => {
  it("is the first name and the label of the first Bid role", () => {
    expect(enquiryReplySignatureOf("Sam Carter", enquirySignatureTeamOf(["specialist"]))).toEqual({
      name: "Sam",
      team: "Specialist",
    });
  });

  it("falls back to the team's own words with no name or no known role", () => {
    expect(enquiryReplySignatureOf("  ", undefined)).toEqual({
      name: "The team",
      team: "Client services",
    });
    expect(enquirySignatureTeamOf([])).toBe("Client services");
  });
});

describe("links and lines", () => {
  it("links https addresses without their trailing full stop, and nothing else", () => {
    expect(enquiryReplyLineSegments("See https://lax.bid/lot/untitled-blue.")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", url: "https://lax.bid/lot/untitled-blue" },
      { kind: "text", text: "." },
    ]);
    expect(enquiryReplyLineSegments("**bold** http://plain.example javascript:alert(1)")).toEqual([
      { kind: "text", text: "**bold** http://plain.example javascript:alert(1)" },
    ]);
  });

  it("keeps the line breaks", () => {
    expect(enquiryReplyTextLines("a\r\nb\rc")).toHaveLength(3);
  });

  it("normalises the body as the server stores it", () => {
    expect(normaliseEnquiryReplyBody("  Hello\r\nthere  \r\n")).toBe("Hello\nthere");
  });
});

describe("the quote", () => {
  it("cuts at 1,000 characters by code point", () => {
    const cut = enquiryReplyQuotedExcerpt("😀".repeat(1200));
    expect(Array.from(cut)).toHaveLength(ENQUIRY_REPLY_MAX_QUOTE_LENGTH + 1);
    expect(cut.endsWith("…")).toBe(true);
    expect(enquiryReplyQuotedExcerpt("short")).toBe("short");
  });

  it("says when the client wrote, or only You wrote without a date", () => {
    expect(enquiryReplyQuoteIntro("2026-12-12T09:14:00.000Z")).toBe("On 12 Dec you wrote:");
    expect(enquiryReplyQuoteIntro("not a date")).toBe("You wrote:");
    expect(enquiryReplyQuoteIntro(undefined)).toBe("You wrote:");
  });
});
