import { describe, expect, it } from "vitest";
import { classifyPdfResponse } from "../classify.js";
import { BID_ORG_ID, SimulatedBooks, testOrgConfigs } from "./index.js";

const request = (path: string, binary: boolean) => ({
  method: "GET" as const,
  url: `https://books.zoho.eu/api/v3${path}?accept=pdf&organization_id=${BID_ORG_ID}`,
  headers: {},
  ...(binary ? { binary: { maxBytes: 1_000_000 } } : {}),
});

describe("SimulatedBooks, reading a PDF", () => {
  it("answers an error to a binary read in bytes, as the real transport does", async () => {
    const books = new SimulatedBooks(testOrgConfigs());
    const response = await books.send(request("/invoices/404", true));
    expect(response.status).toBe(404);
    expect(response.body).toBe("");
    expect(JSON.parse(new TextDecoder().decode(response.bytes))).toMatchObject({ code: 1002 });
  });

  it("keeps the error's classification through classifyPdfResponse", async () => {
    const books = new SimulatedBooks(testOrgConfigs());
    const response = await books.send(request("/invoices/404", true));
    const classified = classifyPdfResponse(response, 0);
    expect(classified.ok).toBe(false);
    if (!classified.ok) expect(classified.error.kind).toBe("not_found");
  });

  it("leaves the reply to a read that is not binary as text", async () => {
    const books = new SimulatedBooks(testOrgConfigs());
    const response = await books.send(request("/invoices/404", false));
    expect(response.bytes).toBeUndefined();
    expect(JSON.parse(String(response.body))).toMatchObject({ code: 1002 });
  });
});
