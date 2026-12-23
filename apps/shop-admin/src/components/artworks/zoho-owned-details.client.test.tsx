// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ZohoOwnedDetails, type ZohoOwnedValues } from "./zoho-owned-details";

const values: ZohoOwnedValues = {
  title: "Quiet Harbour",
  artistName: "Test Painter",
  yearCreated: "2024",
  medium: "Oil on canvas",
  dimensions: "60 × 80 cm",
  slug: "quiet-harbour",
};

const HREF = "https://crm.zoho.eu/crm/org1/tab/Products/5725767000001";

describe("ZohoOwnedDetails", () => {
  it("opens the linked Zoho Product when its address can be built", () => {
    render(
      <ZohoOwnedDetails values={values} zohoUrl={HREF} zohoRecordId="5725767000001">
        <p>LAX fields</p>
      </ZohoOwnedDetails>,
    );
    expect(screen.getByRole("link", { name: /Open in Zoho/ })).toHaveAttribute("href", HREF);
  });

  it("shows the Zoho record id with Copy when there is no CRM address, never a URL as the id", () => {
    render(
      <ZohoOwnedDetails values={values} zohoUrl={null} zohoRecordId="5725767000001">
        <p>LAX fields</p>
      </ZohoOwnedDetails>,
    );
    expect(screen.queryByRole("link", { name: /Open in Zoho/ })).toBeNull();
    expect(screen.getByText("5725767000001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy Zoho record ID" })).toBeInTheDocument();
  });
});
