import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountOverviewHeader } from "./account-overview-header";

const NOW = new Date("2026-12-09T10:00:00Z");

describe("AccountOverviewHeader", () => {
  it("greets the person by first name with their email, and no avatar or repeated tagline", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={NOW}
        overview={{ displayName: "Ada Lovelace", name: "Ada Lovelace", email: "ada@example.com" }}
      />,
    );
    expect(html).toContain("<h1");
    expect(html).toContain("Welcome, Ada");
    expect(html).toContain("ada@example.com");
    expect(html).not.toContain(">AL<");
    expect(html).not.toContain("One lax account");
  });

  it("does not repeat the email when it is already the display name", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={NOW}
        overview={{ displayName: "ada@example.com", name: null, email: "ada@example.com" }}
      />,
    );
    expect(html.match(/ada@example\.com/g)).toHaveLength(1);
    // Without a name the greeting stays "Welcome" rather than welcoming an email address.
    expect(html).toContain(">Welcome<");
    expect(html).not.toContain(">A<");
  });

  it("greets without a name or email", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={NOW}
        overview={{ displayName: "Your lax account", name: null, email: null }}
      />,
    );
    expect(html).toContain(">Welcome<");
    expect(html).not.toContain("size-20");
  });

  it("puts the London date above the title, as a label and not a second heading", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={NOW}
        overview={{ displayName: "Ada Lovelace", name: "Ada Lovelace", email: "ada@example.com" }}
      />,
    );
    expect(html).toContain('<time dateTime="2026-12-09">Wednesday 9 December</time>');
    expect(html.indexOf("Wednesday 9 December")).toBeLessThan(html.indexOf("<h1"));
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("shows the London day, not the viewer's, around midnight", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={new Date("2026-07-09T23:30:00Z")}
        overview={{ displayName: "Ada", name: "Ada", email: null }}
      />,
    );
    expect(html).toContain("Friday 10 July");
  });

  it("keeps the date when the account has no name", () => {
    const html = renderToStaticMarkup(
      <AccountOverviewHeader
        now={NOW}
        overview={{ displayName: "Your lax account", name: null, email: null }}
      />,
    );
    expect(html).toContain("Wednesday 9 December");
    expect(html).toContain(">Welcome<");
  });
});
