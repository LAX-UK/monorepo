import { describe, expect, it } from "vitest";
import {
  buildReplyPreview,
  firstNameOf,
  lineSegments,
  quoteIntro,
  quotedExcerpt,
  replyGreeting,
} from "./enquiry-reply-preview";

// The same inputs as the email's own render test (packages/email bid-enquiry-reply.render.test.ts),
// so the preview and the email say the same things.
const input = {
  recipientName: "Alex Morgan",
  body: "Thank you for your patience. The work is still available.\nThe condition report is on the lot page:\nhttps://lax.bid/lot/untitled-blue.",
  signature: { name: "Sam", team: "Client services" },
  quote: {
    text: "Is the frame original?\nCould I see it on Thursday?",
    at: "2026-12-12T09:14:00.000Z",
  },
};

describe("buildReplyPreview", () => {
  it("greets by first name, keeps line breaks, signs and quotes like the email", () => {
    const preview = buildReplyPreview(input);
    expect(preview.greeting).toBe("Hello Alex,");
    expect(preview.body).toHaveLength(3);
    expect(preview.signature).toEqual(["Sam", "Client services, lax bid"]);
    expect(preview.quote?.intro).toBe("On 12 Dec you wrote:");
    expect(preview.quote?.text).toHaveLength(2);
  });

  it("links https addresses without their trailing full stop, and nothing else", () => {
    expect(lineSegments("See https://lax.bid/lot/untitled-blue.")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", url: "https://lax.bid/lot/untitled-blue" },
      { kind: "text", text: "." },
    ]);
    expect(lineSegments("**bold** http://plain.example javascript:alert(1)")).toEqual([
      { kind: "text", text: "**bold** http://plain.example javascript:alert(1)" },
    ]);
  });

  it("says Hello with no name", () => {
    expect(replyGreeting("  ")).toBe("Hello,");
    expect(replyGreeting(null)).toBe("Hello,");
    expect(firstNameOf("  Daniel   Price ")).toBe("Daniel");
  });

  it("cuts the quote at 1,000 characters by code point and says You wrote without a date", () => {
    const long = "😀".repeat(1200);
    const cut = quotedExcerpt(long);
    expect(Array.from(cut)).toHaveLength(1001);
    expect(cut.endsWith("…")).toBe(true);
    expect(quotedExcerpt("short")).toBe("short");
    expect(quoteIntro("not a date")).toBe("You wrote:");
    expect(quoteIntro(undefined)).toBe("You wrote:");
  });

  it("leaves the quote out when the client's message is blank", () => {
    expect(
      buildReplyPreview({ ...input, quote: { text: "  ", at: "2026-12-12T09:14:00Z" } }).quote,
    ).toBeNull();
    expect(buildReplyPreview({ ...input, quote: null }).quote).toBeNull();
  });

  it("previews the body as the server will store it: trimmed, with line endings normalised", () => {
    const preview = buildReplyPreview({ ...input, body: "  Hello\r\nthere  \r\n" });
    expect(preview.body).toEqual([
      [{ kind: "text", text: "Hello" }],
      [{ kind: "text", text: "there" }],
    ]);
  });
});
