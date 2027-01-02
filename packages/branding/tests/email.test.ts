import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_ACCENTS_ON_DARK } from "../src/brand-identity.js";
import { EMAIL_DARK, emailAccentColorOnDark, emailLinkColorOnDark } from "../src/email-dark.js";
import { COLORS, emailLinkColor } from "../src/tokens.js";

describe("email branding URLs", () => {
  const originalAssets = process.env.EMAIL_ASSETS_BASE_URL;
  const originalPublic = process.env.NEXT_PUBLIC_SITE_URL;
  const originalWebOrigin = process.env.WEB_ORIGIN;

  beforeEach(() => {
    vi.resetModules();
    // process.env values must be actually unset (not "undefined" string) so the
    // module-level fallback chain in `email.ts` behaves as intended.
    Reflect.deleteProperty(process.env, "EMAIL_ASSETS_BASE_URL");
    Reflect.deleteProperty(process.env, "NEXT_PUBLIC_SITE_URL");
    Reflect.deleteProperty(process.env, "WEB_ORIGIN");
  });

  afterEach(() => {
    if (originalAssets === undefined) {
      Reflect.deleteProperty(process.env, "EMAIL_ASSETS_BASE_URL");
    } else {
      process.env.EMAIL_ASSETS_BASE_URL = originalAssets;
    }
    if (originalPublic === undefined) {
      Reflect.deleteProperty(process.env, "NEXT_PUBLIC_SITE_URL");
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalPublic;
    }
    if (originalWebOrigin === undefined) {
      Reflect.deleteProperty(process.env, "WEB_ORIGIN");
    } else {
      process.env.WEB_ORIGIN = originalWebOrigin;
    }
  });

  it("falls back to localhost when no branding env is set", async () => {
    const { EMAIL_SITE_URL, EMAIL_LOGO_URL, EMAIL_LOGO_URL_2X } = await import("../src/email.js");
    expect(EMAIL_SITE_URL).toBe("http://localhost:3000");
    expect(EMAIL_LOGO_URL).toBe("http://localhost:3000/email/lax-bid-email.png");
    expect(EMAIL_LOGO_URL_2X).toBe("http://localhost:3000/email/lax-bid-email@2x.png");
  });

  it("uses WEB_ORIGIN when asset and public site URL are unset", async () => {
    process.env.WEB_ORIGIN = "https://test-app.example/";
    const { EMAIL_SITE_URL, EMAIL_LOGO_URL } = await import("../src/email.js");
    expect(EMAIL_SITE_URL).toBe("https://test-app.example");
    expect(EMAIL_LOGO_URL).toBe("https://test-app.example/email/lax-bid-email.png");
  });

  it("prefers EMAIL_ASSETS_BASE_URL over NEXT_PUBLIC_SITE_URL", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://wrong.example";
    process.env.EMAIL_ASSETS_BASE_URL = "https://cdn.example/";
    const { EMAIL_SITE_URL, EMAIL_LOGO_URL } = await import("../src/email.js");
    expect(EMAIL_SITE_URL).toBe("https://cdn.example");
    expect(EMAIL_LOGO_URL).toBe("https://cdn.example/email/lax-bid-email.png");
  });
});

describe("email brand values", () => {
  it("edges the primary button with the light --lax-subtle token", () => {
    const css = readFileSync(new URL("../public/lax-system.css", import.meta.url), "utf8");
    expect(css).toContain(`--lax-subtle: light-dark(${COLORS.ctaEdge},`);
  });
});

describe("designed dark email values", () => {
  const css = readFileSync(new URL("../public/lax-system.css", import.meta.url), "utf8");
  const darkSide = (token: string) => {
    const match = new RegExp(`${token}: light-dark\\([^,]+,\\s*(#[0-9a-f]{6})\\)`).exec(css);
    return match?.[1];
  };

  it.each([
    ["page", "--lax-page"],
    ["surface", "--lax-surface"],
    ["fg", "--lax-fg"],
    ["secondary", "--lax-muted"],
    ["muted", "--lax-subtle"],
    ["line", "--lax-line"],
    ["lineSoft", "--lax-line-subtle"],
    ["alert", "--lax-danger"],
  ] as const)("takes %s from the dark side of %s", (key, token) => {
    expect(EMAIL_DARK[key]).toBe(darkSide(token));
  });

  const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  it("keeps text at 4.5:1 and the button's shape at 3:1", () => {
    const accents = Object.values(PRODUCT_ACCENTS_ON_DARK).filter((value) => value !== null);
    for (const text of [EMAIL_DARK.fg, EMAIL_DARK.secondary, EMAIL_DARK.muted, ...accents]) {
      expect(contrast(text, EMAIL_DARK.surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(EMAIL_DARK.secondary, EMAIL_DARK.coverPaper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(EMAIL_DARK.ctaOn, EMAIL_DARK.ctaBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(EMAIL_DARK.ctaBg, EMAIL_DARK.surface)).toBeGreaterThanOrEqual(3);
  });

  it("uses each product's on-dark accent, and neutral for lax art and staff mail", () => {
    expect(emailAccentColorOnDark("bid", "auction")).toBe("#a5b7e9");
    expect(emailAccentColorOnDark("shop", "finance")).toBe("#d6a8d4");
    expect(emailAccentColorOnDark("account", "account")).toBe("#2dd4bf");
    expect(emailAccentColorOnDark("art", "account")).toBe(EMAIL_DARK.fg);
    expect(emailAccentColorOnDark("bid", "admin")).toBe(EMAIL_DARK.fg);
    expect(emailAccentColorOnDark("shop", "alert")).toBe(EMAIL_DARK.alert);
    expect(emailLinkColorOnDark("art")).toBe(EMAIL_DARK.fg);
  });

  it("links in each product's accent, and ink for lax art, all readable as text on the card", () => {
    expect(emailLinkColor("bid")).toBe(COLORS.link);
    expect(emailLinkColor("shop")).toBe("#5a2a5c");
    expect(emailLinkColor("account")).toBe("#0f766e");
    expect(emailLinkColor("art")).toBe(COLORS.ink);
    for (const product of ["bid", "shop", "art", "account"] as const) {
      expect(contrast(emailLinkColor(product), COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
