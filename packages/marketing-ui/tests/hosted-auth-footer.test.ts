import { describe, expect, it } from "vitest";
import { FOOTER_LEGAL } from "../src/footer-legal-column.js";

// packages/auth cannot depend on marketing-ui, so the hosted sign-in copy is checked from here.
// It lives outside src so the package build never compiles another package's source.
describe("hosted sign-in footer", () => {
  it("names the privacy document as the shared footer does", async () => {
    const { HOSTED_COPY } = await import("../../auth/src/hosted-auth/copy.js");
    expect(HOSTED_COPY.footer.privacy).toBe(FOOTER_LEGAL.privacy);
  });
});
