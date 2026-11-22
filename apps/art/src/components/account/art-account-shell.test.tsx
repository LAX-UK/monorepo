import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/account",
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(),
}));

import { contactLinkLines } from "@/components/exhibition/art-exhibition-contact-links";
import { ArtAccountShell } from "./art-account-shell";

/** No hyphen or other break point: the address that ran past the screen edge at 375px. */
const LONG_EMAIL = "alexandra.montgomeryfitzwilliam.collections@northbankcontemporarygallery.co.uk";

describe("long email addresses", () => {
  it("wrap inside the account header instead of widening the page", () => {
    const html = renderToStaticMarkup(
      <ArtAccountShell
        layout="account"
        title="Account"
        nav={[]}
        identity={{ name: "Alexandra", email: LONG_EMAIL, initials: "A" }}
      >
        <p>Body</p>
      </ArtAccountShell>,
    );
    // The band centres its column, so the column must be allowed to shrink to the screen, and the
    // email must break anywhere.
    expect(html).toMatch(
      new RegExp(
        `<div class="[^"]*\\bmax-w-full min-w-0\\b[^"]*">(?:(?!</div>).)*<p class="[^"]*\\bbreak-all\\b[^"]*">${LONG_EMAIL}</p>`,
      ),
    );
  });

  it("wrap in an exhibition's contact links", () => {
    const html = renderToStaticMarkup(
      <div>{contactLinkLines({ email: LONG_EMAIL, phone: null })}</div>,
    );
    expect(html).toMatch(/<a [^>]*class="[^"]*\bbreak-all\b[^"]*"[^>]*>/);
    expect(html).toContain(`href="mailto:${LONG_EMAIL}"`);
  });
});
