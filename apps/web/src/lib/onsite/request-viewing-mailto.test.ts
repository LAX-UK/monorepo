import { describe, expect, it, vi } from "vitest";
import { buildRequestViewingMailto } from "./request-viewing-mailto";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://lax.example" }));

const SALE = { id: "sale-1", title: "Winter sale" };

function bodyOf(href: string): string {
  const query = href.split("?")[1] ?? "";
  return decodeURIComponent(new URLSearchParams(query).get("body") ?? "");
}

describe("buildRequestViewingMailto", () => {
  it("writes the sale page as an absolute link", () => {
    const href = buildRequestViewingMailto({ sale: SALE, lotTitle: "Coastal study" });
    expect(href).toMatch(/^mailto:/);
    expect(bodyOf(href)).toContain("Sale page: https://lax.example/sales/winter-sale/sale-1\n");
  });

  it("carries the sale and lot in the subject and the requested wording", () => {
    const href = buildRequestViewingMailto({
      sale: SALE,
      lotTitle: "Coastal study",
      request: "a viewing or phone bidding",
      subjectPrefix: "Appointment",
    });
    expect(decodeURIComponent(href)).toContain("subject=Appointment: Winter sale — Coastal study");
    expect(bodyOf(href)).toContain("I would like to arrange a viewing or phone bidding for:");
  });
});
