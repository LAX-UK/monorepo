import { describe, expect, it } from "vitest";
import { FOOTER_LEGAL, buildFooterLegalColumn } from "./footer-legal-column.js";
import { LEGAL_DOCUMENT_NAMES } from "./legal/legal-document-names.js";

describe("buildFooterLegalColumn", () => {
  it("lists the index, terms, privacy, cookies and cookie settings in that order", () => {
    const column = buildFooterLegalColumn("bid", {
      cookiePreferences: "#cookie-preferences",
      cookies: "/cookies",
      privacy: "/privacy",
      terms: "/terms",
      index: "/legal",
    });
    expect(column?.title).toBe("Legal");
    expect(column?.links.map((link) => link.label)).toEqual([
      "Legal and policies",
      "Terms",
      "Privacy notice",
      "Cookie policy",
      "Cookie settings",
    ]);
  });

  it("adds shipping and logistics after cookies, only where the product gives a page", () => {
    const withShipping = buildFooterLegalColumn("bid", {
      cookies: "/cookies",
      shipping: "/shipping",
      cookiePreferences: "#cookie-preferences",
    });
    expect(withShipping?.links).toEqual([
      { label: "Cookie policy", href: "/cookies" },
      { label: "Shipping & logistics", href: "/shipping" },
      { label: "Cookie settings", href: "#cookie-preferences" },
    ]);
    const without = buildFooterLegalColumn("shop", { cookies: "/legal/cookies" });
    expect(without?.links.map((link) => link.label)).not.toContain("Shipping & logistics");
  });

  it("names each document as the company that runs the product names it", () => {
    for (const product of ["shop", "art"] as const) {
      const column = buildFooterLegalColumn(product, { cookies: "/legal/cookies" });
      expect(column?.links).toEqual([{ label: "Cookie notice", href: "/legal/cookies" }]);
    }
  });

  it("leaves out a page the product does not have", () => {
    const column = buildFooterLegalColumn("shop", { terms: "/terms", privacy: "/privacy" });
    expect(column?.links).toEqual([
      { label: "Terms", href: "/terms" },
      { label: "Privacy notice", href: "/privacy" },
    ]);
  });

  it("returns no column when nothing can be linked", () => {
    expect(buildFooterLegalColumn("art", {})).toBeNull();
  });

  it("keeps the product-free names in step with every company's", () => {
    for (const names of Object.values(LEGAL_DOCUMENT_NAMES)) {
      expect(names.terms).toBe(FOOTER_LEGAL.terms);
      expect(names.privacy).toBe(FOOTER_LEGAL.privacy);
    }
  });
});
