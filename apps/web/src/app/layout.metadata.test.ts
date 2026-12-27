import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LAX_LANG, laxViewport, productTitleTemplate } from "@auction/branding";
import { describe, expect, it } from "vitest";
import { rootMetadataBase } from "../lib/seo/metadata-factory";

describe("lax bid root layout metadata", () => {
  it("titles pages with the shared template and the product name", () => {
    const { title } = rootMetadataBase();
    expect(title).toMatchObject({ template: productTitleTemplate("bid").template });
    expect(title).toMatchObject({ template: "%s · lax bid" });
  });

  it("takes the toolbar colour from the shared viewport", () => {
    // The layout module pulls in the whole app shell, so its exports are read by name.
    const source = readFileSync(join(__dirname, "layout.tsx"), "utf8");
    expect(source).toContain("export const viewport: Viewport = laxViewport();");
    expect(laxViewport().themeColor).toHaveLength(2);
  });

  it("writes the shared UK English language on the page", () => {
    const source = readFileSync(join(__dirname, "layout.tsx"), "utf8");
    expect(source).toContain("lang={LAX_LANG}");
    expect(LAX_LANG).toBe("en-GB");
  });
});
