// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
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
    render(
      <ArtAccountShell
        layout="account"
        title="Account"
        nav={[]}
        identity={{ name: "Alexandra", email: LONG_EMAIL, initials: "A" }}
      >
        <p>Body</p>
      </ArtAccountShell>,
    );
    const email = screen.getByText(LONG_EMAIL);
    expect(email.className).toContain("break-all");
    // The band centres its column, so the column must be allowed to shrink to the screen.
    expect(email.parentElement?.className).toMatch(/\bmax-w-full\b/);
    expect(email.parentElement?.className).toMatch(/\bmin-w-0\b/);
  });

  it("wrap in an exhibition's contact links", () => {
    render(<div>{contactLinkLines({ email: LONG_EMAIL, phone: null })}</div>);
    expect(screen.getByRole("link", { name: LONG_EMAIL }).className).toContain("break-all");
  });
});
