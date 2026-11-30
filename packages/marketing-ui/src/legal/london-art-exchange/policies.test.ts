import { describe, expect, it } from "vitest";
import { legalPolicyPlaceholders, legalPolicyTexts } from "../policy/policy-document.js";
import { LAX_ART_LEGAL_INDEX, LAX_ART_POLICIES, LAX_ART_POLICY_ORDER } from "./index.js";

describe("London Art Exchange Ltd policies", () => {
  it("lists every policy once in the legal index", () => {
    expect([...LAX_ART_POLICY_ORDER].sort()).toEqual(Object.keys(LAX_ART_POLICIES).sort());
    expect(new Set(LAX_ART_POLICY_ORDER).size).toBe(LAX_ART_POLICY_ORDER.length);
    expect(LAX_ART_LEGAL_INDEX.groups.map((group) => group.title)).toEqual([
      "Buying from us",
      "Your data",
      "Our standards",
    ]);
  });

  it("are published in full, with numbered sections and no placeholders", () => {
    for (const policy of Object.values(LAX_ART_POLICIES)) {
      expect(policy.release.status, policy.slug).toBe("approved");
      expect(policy.document.sections.length, policy.slug).toBeGreaterThan(0);
      expect(policy.document.sections[0]?.heading, policy.slug).toMatch(/^1\. /);
      expect(legalPolicyPlaceholders(policy.document), policy.slug).toEqual([]);
      expect(policy.artPath).toBe(`/legal/${policy.slug}`);
    }
  });

  it("are dated versions: the contact email change is 1.1 with a change log, the cookie notice is untouched", () => {
    for (const policy of Object.values(LAX_ART_POLICIES)) {
      if (policy.slug === "cookies") {
        expect(policy.release.version).toBe("1.0");
        expect(policy.release.lastUpdated).toBe("2026-08-12");
        expect(policy.release.changeLog).toBeUndefined();
        continue;
      }
      expect(policy.release.version, policy.slug).toBe("1.1");
      expect(policy.release.lastUpdated, policy.slug).toBe("2026-11-09");
      expect(policy.release.changeLog, policy.slug).toEqual([
        {
          version: "1.1",
          date: "2026-11-09",
          summary: "Contact email changed to info@thelax.art.",
        },
      ]);
    }
  });

  it("quote the contact email as info@thelax.art and no other lax.art address", () => {
    for (const policy of Object.values(LAX_ART_POLICIES)) {
      const text = legalPolicyTexts(policy.document).join("\n");
      expect(text, policy.slug).not.toContain("info@lax.art");
    }
  });

  it("write every title and heading in sentence case, keeping acronyms and defined terms", () => {
    // Capitalised in the body because the terms define them (clause 2.4) or name themselves so.
    const definedTerms = /\b(Terms|Consumers?|Business Customers?)\b/g;
    const acronyms = /\b(AML|ADR)\b/g;
    for (const policy of Object.values(LAX_ART_POLICIES)) {
      const headings = [
        policy.document.title,
        ...policy.document.sections.map((section) => section.heading),
      ];
      for (const heading of headings) {
        const rest = heading
          .replace(definedTerms, "")
          .replace(acronyms, "")
          .replace(/^(\d+\. )?\S/, "");
        expect(rest, `${policy.slug}: ${heading}`).not.toMatch(/\b[A-Z]/);
      }
    }
    expect(LAX_ART_POLICIES.terms.document.title).toBe("Website and gallery sale terms");
    expect(LAX_ART_POLICIES.privacy.document.title).toBe("Privacy notice");
  });

  it("keep the defined terms capitalised where the body uses them", () => {
    const headings = LAX_ART_POLICIES.terms.document.sections.map((section) => section.heading);
    expect(headings).toContain("20. Liability to Consumers");
    expect(headings).toContain("21. Business Customers");
    const terms = legalPolicyTexts(LAX_ART_POLICIES.terms.document).join("\n");
    expect(terms).toContain("you are a Consumer. If not, you are a Business Customer.");
  });

  it("name terms, privacy and cookies as every link to them does", () => {
    expect(LAX_ART_POLICIES.terms.label).toBe("Terms");
    expect(LAX_ART_POLICIES.privacy.label).toBe("Privacy notice");
    expect(LAX_ART_POLICIES.cookies.label).toBe("Cookie notice");
  });

  it("name the company and its registration as published", () => {
    const terms = legalPolicyTexts(LAX_ART_POLICIES.terms.document).join("\n");
    expect(terms).toContain(
      "We are registered in England and Wales under company number 12874213.",
    );
  });
});
