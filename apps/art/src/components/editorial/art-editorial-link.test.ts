import { buttonVariants } from "@auction/ui/lax/button-variants";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArtEditorialLink } from "./art-editorial-link";

function render(href: string | null) {
  return renderToStaticMarkup(createElement(ArtEditorialLink, { href }, "The Art Newspaper"));
}

describe("ArtEditorialLink", () => {
  it("opens external links in a new tab and tells screen readers so", () => {
    const html = render("https://www.theartnewspaper.com/lax");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('<span class="sr-only"> (opens in a new tab)</span>');
  });

  it("keeps site paths in the same tab without the new-tab notice", () => {
    const html = render("/stories/press");
    expect(html).not.toContain("_blank");
    expect(html).not.toContain("opens in a new tab");
  });

  it("renders unsafe links as plain text", () => {
    expect(render("javascript:alert(1)")).toBe("<span>The Art Newspaper</span>");
  });

  it("serves a mailto link as a real mailto: inside the email_off markers", () => {
    const html = render("mailto:info@lax.art");
    expect(html).toContain('<a href="mailto:info@lax.art"');
    expect(html.startsWith('<span hidden=""><!--email_off--></span>')).toBe(true);
    expect(html.endsWith('<span hidden=""><!--/email_off--></span>')).toBe(true);
  });

  describe("as a button", () => {
    const button = { variant: "primary", size: "lg" } as const;
    const renderButton = (href: string | null) =>
      renderToStaticMarkup(createElement(ArtEditorialLink, { href, button }, "Read more"));

    it("keeps the site-path, external and mailto behaviour", () => {
      expect(renderButton("/stories/press")).toMatch(/<a [^>]*href="\/stories\/press"/);
      expect(renderButton("/stories/press")).not.toContain("_blank");
      const external = renderButton("https://www.theartnewspaper.com/lax");
      expect(external).toContain('target="_blank"');
      expect(external).toContain('<span class="sr-only"> (opens in a new tab)</span>');
      const mail = renderButton("mailto:info@lax.art");
      expect(mail).toContain('href="mailto:info@lax.art"');
      expect(mail.startsWith('<span hidden=""><!--email_off--></span>')).toBe(true);
    });

    it("still renders an unsafe link as text, in the button shape", () => {
      const html = renderButton("javascript:alert(1)");
      expect(html.startsWith("<span")).toBe(true);
      expect(html).not.toContain("<a ");
      const classes = html.replaceAll("&amp;", "&");
      for (const cls of buttonVariants({ variant: "primary", size: "lg" }).split(" ")) {
        expect(classes).toContain(cls);
      }
    });
  });
});
