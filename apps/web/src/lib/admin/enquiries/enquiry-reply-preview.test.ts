import { describe, expect, it } from "vitest";
import { buildReplyPreview } from "./enquiry-reply-preview";

// The same inputs as the email's own render test (packages/email bid-enquiry-reply.render.test.ts).
// The rules themselves are pinned in @auction/domain; this checks the preview is built from them.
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
    expect(preview.body[2]).toEqual([
      { kind: "link", url: "https://lax.bid/lot/untitled-blue" },
      { kind: "text", text: "." },
    ]);
    expect(preview.signature).toEqual(["Sam", "Client services, lax bid"]);
    expect(preview.quote?.intro).toBe("On 12 Dec you wrote:");
    expect(preview.quote?.text).toHaveLength(2);
  });

  it("says Hello with no name", () => {
    expect(buildReplyPreview({ ...input, recipientName: "  " }).greeting).toBe("Hello,");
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

  it("cuts a long quote at 1,000 characters like the email", () => {
    const preview = buildReplyPreview({
      ...input,
      quote: { text: "😀".repeat(1200), at: "2026-12-12T09:14:00Z" },
    });
    const first = preview.quote?.text[0]?.[0];
    expect(first?.kind === "text" && Array.from(first.text)).toHaveLength(1001);
  });
});
