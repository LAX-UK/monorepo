import { describe, expect, it } from "vitest";
import { emailProductFor } from "./email-product.js";
import { renderEmail } from "./render.js";

const base = {
  reference: "E-1042",
  recipientName: "Alex Morgan",
  body: "Thank you for your patience. The work is still available.\nThe condition report is on the lot page:\nhttps://lax.bid/lot/untitled-blue.",
  signatureName: "Sam",
  signatureTeam: "Client services",
  quotedText: "Is the frame original?\nCould I see it on Thursday?",
  quotedAt: "2026-12-12T09:14:00.000Z",
  privacyUrl: "https://lax.bid/privacy",
  replyTo: "replies+abc-def@inbound.example.test",
};

describe("bid-enquiry-reply", () => {
  it("renders the answer, signature, quote and footer", async () => {
    const email = await renderEmail("bid-enquiry-reply", base);
    expect(email.subject).toBe("Re: Your enquiry (E-1042)");
    expect(email.text).toContain("Hello Alex,");
    expect(email.text).toContain("Thank you for your patience.");
    expect(email.text).toContain("Sam");
    expect(email.text).toContain("Client services, lax bid");
    expect(email.text).toContain("On 12 Dec you wrote:");
    expect(email.text).toContain("Could I see it on Thursday?");
    expect(email.text).toContain("Reply to this email to answer. Your reference is E-1042.");
    expect(email.text).toContain("lax bid is operated by London Auction Xchange LTD.");
    expect(email.text).toContain("156 New Cavendish Street");
    expect(email.text).not.toContain("London Art Exchange");
    expect(email.html).toContain("https://lax.bid/privacy");
  });

  it("matches the snapshot", async () => {
    const email = await renderEmail("bid-enquiry-reply", base);
    // The site address and the copyright year vary with the environment and the date.
    const stable = email.text.replace(/^http\S+/, "<site>").replace(/© \d{4}/, "© <year>");
    expect(stable).toMatchSnapshot();
  });

  it("keeps line breaks and links https addresses without their trailing full stop", async () => {
    const email = await renderEmail("bid-enquiry-reply", base);
    expect(email.html).toContain('href="https://lax.bid/lot/untitled-blue"');
    expect(email.html).toMatch(/available\.<br\s*\/?>The condition report/);
  });

  it("does not parse anything but https links", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      body: "**bold** <b>x</b> http://plain.example javascript:alert(1)",
    });
    expect(email.html).not.toContain("<b>x</b>");
    expect(email.html).not.toContain('href="http://plain.example"');
    expect(email.html).not.toContain('href="javascript:');
    expect(email.text).toContain("**bold**");
  });

  it("escapes markup in the staff text and the quote", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      body: '<script>alert(1)</script> "x"',
      quotedText: "<img src=x onerror=alert(1)>",
    });
    expect(email.html).not.toContain("<script>alert");
    expect(email.html).not.toContain("<img src=x");
  });

  it("quotes at most 1,000 characters of the client's message", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      quotedText: `${"a".repeat(1500)}ENDMARK`,
    });
    expect(email.text).not.toContain("ENDMARK");
    expect(email.text).toContain(`${"a".repeat(1000)}…`);
    expect(email.text).not.toContain("a".repeat(1001));
  });

  it("leaves out the quote when there is none, and greets by a plain hello without a name", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      recipientName: undefined,
      quotedText: undefined,
      quotedAt: undefined,
    });
    expect(email.text).toContain("Hello,");
    expect(email.text).not.toContain("you wrote");
  });

  it("says 'You wrote:' when the quoted time is not a date", async () => {
    for (const quotedAt of ["not a date", "", "2026-13-45T99:00:00Z"]) {
      const email = await renderEmail("bid-enquiry-reply", { ...base, quotedAt });
      expect(email.text).toContain("You wrote:");
      expect(email.text).not.toContain("Invalid");
      expect(email.text).not.toContain("NaN");
    }
  });

  it("cuts the quote by code point, never through a surrogate pair", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      quotedText: `${"😀".repeat(999)}ab${"c".repeat(50)}`,
    });
    expect(email.text).toContain(`${"😀".repeat(999)}a…`);
    expect(email.text).not.toContain("�");
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    expect(lone.test(email.text)).toBe(false);
  });

  it("keeps a quote of exactly 1,000 characters whole", async () => {
    const email = await renderEmail("bid-enquiry-reply", {
      ...base,
      quotedText: "😀".repeat(1000),
    });
    expect(email.text).toContain("😀".repeat(1000));
    expect(email.text).not.toContain(`${"😀".repeat(1000)}…`);
  });

  it("is sent by lax bid", () => {
    expect(emailProductFor("bid-enquiry-reply", base)).toBe("bid");
  });
});
