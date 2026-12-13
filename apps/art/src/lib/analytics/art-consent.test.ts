import { describe, expect, it } from "vitest";
import {
  artConsentCookie,
  buildGtagInitSnippet,
  parseArtConsent,
  readArtConsent,
} from "./art-consent";

describe("Art analytics consent", () => {
  it("treats anything but an explicit choice as undecided", () => {
    expect(parseArtConsent("granted")).toBe("granted");
    expect(parseArtConsent("denied")).toBe("denied");
    expect(parseArtConsent(undefined)).toBeNull();
    expect(parseArtConsent("yes")).toBeNull();
  });

  it("stores the choice for 180 days and marks it secure on https", () => {
    expect(artConsentCookie("granted", true)).toBe(
      "lax_art_consent=granted; Path=/; Max-Age=15552000; SameSite=Lax; Secure",
    );
    expect(artConsentCookie("denied", false)).not.toContain("Secure");
  });

  it("configures only the given GA4 stream", () => {
    expect(buildGtagInitSnippet("G-YGZCF5FD67")).toContain(`gtag('config',"G-YGZCF5FD67")`);
  });

  it("sets Consent Mode defaults to denied before any tag call", () => {
    const snippet = buildGtagInitSnippet("G-YGZCF5FD67");
    const order = ["consent','default'", "gtag('js'", "consent','update'", "gtag('config'"].map(
      (needle) => snippet.indexOf(needle),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(snippet).toContain('"analytics_storage":"denied"');
    expect(snippet).toContain('"ad_storage":"denied"');
  });
});

describe("readArtConsent", () => {
  it("reads the stored choice from the browser's cookie string", () => {
    expect(readArtConsent("lax_theme=dark; lax_art_consent=granted; _ga=1")).toBe("granted");
    expect(readArtConsent("lax_art_consent=denied")).toBe("denied");
  });

  it("gives null when nothing valid was stored", () => {
    expect(readArtConsent("")).toBeNull();
    expect(readArtConsent("lax_art_consent=maybe")).toBeNull();
    expect(readArtConsent("x_lax_art_consent=granted")).toBeNull();
  });
});
