import type { AlertsPageVm } from "@/server/domain/account-alerts.vm";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AlertsContent } from "./alerts-content";

vi.mock("@/components/alert-preferences.client", () => ({ AlertPreferences: () => null }));

const page = {
  description: "Alert emails from lax bid and lax shop, sent to m•••@example.com.",
  notice: null,
  sections: [],
} as unknown as AlertsPageVm;

describe("AlertsContent", () => {
  it("links the first mention of each offered product in the lead", () => {
    const html = renderToStaticMarkup(
      <AlertsContent
        page={page}
        productHrefs={{ bid: "https://lax.bid", shop: "https://shop.lax.art" }}
      />,
    );
    const lead = html.slice(html.indexOf("<p"), html.indexOf("</p>"));
    expect(lead).toContain('<a href="https://lax.bid"');
    expect(lead).toContain('href="https://shop.lax.art"');
  });

  it("leaves a product without an address as plain text", () => {
    const html = renderToStaticMarkup(
      <AlertsContent page={page} productHrefs={{ bid: "https://lax.bid" }} />,
    );
    const lead = html.slice(html.indexOf("<p"), html.indexOf("</p>"));
    expect(lead.match(/<a /g)).toHaveLength(1);
    expect(lead).toContain('data-product="shop"');
  });
});
