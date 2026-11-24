import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LegalDocument, LegalSection } from "./legal-document.js";
import { LAX_ART_POLICIES } from "./london-art-exchange/index.js";
import { LegalPolicyPage } from "./policy/legal-policy-page.js";

function dateLine(container: HTMLElement) {
  return container.querySelector(".lax-legal__meta");
}

describe("LegalDocument", () => {
  it("writes an ISO date itself: 'Last updated', the house date style, inside <time dateTime>", () => {
    const { container } = render(
      <LegalDocument title="Privacy notice" lastUpdated="2026-11-09" version="1.1">
        <p>Body</p>
      </LegalDocument>,
    );
    expect(dateLine(container)?.textContent).toBe("Last updated 9 Nov 2026 · Version 1.1");
    const time = container.querySelector("time");
    expect(time?.getAttribute("dateTime")).toBe("2026-11-09");
    expect(time?.textContent).toBe("9 Nov 2026");
  });

  it("still takes a date already written out, under the same label", () => {
    const { container } = render(
      <LegalDocument title="Legal" lastUpdated={{ label: "21 April 2026" }}>
        <p>Body</p>
      </LegalDocument>,
    );
    expect(dateLine(container)?.textContent).toBe("Last updated 21 April 2026");
    expect(container.querySelector("time")).toBeNull();
  });

  it("has no date line without a date or a version", () => {
    const { container } = render(
      <LegalDocument title="Legal">
        <p>Body</p>
      </LegalDocument>,
    );
    expect(dateLine(container)).toBeNull();
  });

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <main>
        <LegalDocument
          title="Website and gallery sale terms"
          lastUpdated="2026-11-09"
          version="1.1"
          toc={[{ id: "scope", label: "Scope of these Terms" }]}
        >
          <LegalSection id="scope" heading="Scope of these Terms">
            <p>These Terms govern your use of the Website.</p>
          </LegalSection>
        </LegalDocument>
      </main>,
    );
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});

describe("LegalPolicyPage", () => {
  it("dates a London Art Exchange policy 'Last updated', not 'Effective date'", () => {
    const policy = LAX_ART_POLICIES.terms;
    const { container } = render(
      <LegalPolicyPage
        document={policy.document}
        release={policy.release}
        draft={false}
        hubLabel="Policies"
        hubLinks={[]}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Website and gallery sale terms",
    );
    expect(dateLine(container)?.textContent).toBe("Last updated 9 Nov 2026 · Version 1.1");
    expect(container.textContent).not.toContain("Effective date");
  });
});

describe("LegalPolicyPage tables (CSW-84)", () => {
  it("puts each wide table in a focusable region named by its caption", () => {
    const policy = LAX_ART_POLICIES.cookies;
    render(
      <LegalPolicyPage
        document={policy.document}
        release={policy.release}
        draft={false}
        hubLabel="Policies"
        hubLinks={[]}
      />,
    );
    const tables = screen.getAllByRole("table");
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      const caption = table.querySelector("caption")?.textContent ?? "";
      expect(caption).not.toBe("");
      const region = screen.getByRole("region", { name: caption });
      expect(region).toContainElement(table);
      expect(region).toHaveAttribute("tabindex", "0");
    }
  });
});
